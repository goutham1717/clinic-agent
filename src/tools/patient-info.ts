import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getClinicId } from "../services/database";
import { getCurrentAuthContext } from "../services/graphql";

config();

/**
 * SQL-based patient information tool
 * 
 * Retrieves comprehensive patient information including:
 * - Basic patient profile
 * - Appointment history
 * - Prescriptions with symptoms, diagnosis, medications
 * - Lab results and vitals
 */

export const getPatientInfoTool = new DynamicStructuredTool({
  name: "get_patient_info",
  description: `CRITICAL: Use this tool whenever the user asks about patient information, medical history, prescriptions, symptoms, diagnosis, or medications.

  ALWAYS use this tool when the user asks questions like:
  - "Show me patient information for [name/phone]"
  - "What are the symptoms for patient [name]?"
  - "What medications is [patient] taking?"
  - "Show me prescription history for [patient]"
  - "What's the diagnosis for [patient]?"
  - "Show me lab results for [patient]"
  - Any question about a specific patient's medical data

  This tool queries the clinic's database to get comprehensive patient information including medical history, prescriptions, symptoms, diagnosis, and medications.

  Parameters:
  - patientIdentifier: REQUIRED. Can be patient name (first_name or last_name), mobile number, or patientProfileId
  - clinicId: Optional. Defaults to CLINIC_ID from environment. The clinic identifier.
  - includeHistory: Optional. Include appointment history (default: true)
  - includePrescriptions: Optional. Include prescription details with symptoms/diagnosis/medications (default: true)`,
  schema: z.object({
    patientIdentifier: z.string().describe(
      "Patient identifier: can be first_name, last_name, mobile number, or patientProfileId"
    ),
    clinicId: z.string().optional().describe(
      "Optional: Clinic ID. If not provided, will use CLINIC_ID from environment variables or extract from JWT token"
    ),
    includeHistory: z.boolean().optional().describe(
      "Include appointment history (default: true)"
    ),
    includePrescriptions: z.boolean().optional().describe(
      "Include prescription details with symptoms, diagnosis, medications (default: true)"
    ),
  }),
  func: async ({ patientIdentifier, clinicId, includeHistory = true, includePrescriptions = true }) => {
    console.log("[get_patient_info] Invoked with args:", {
      patientIdentifier,
      clinicId,
      includeHistory,
      includePrescriptions,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      console.log("[get_patient_info] Auth context present:", Boolean(authContext));
      console.log("[get_patient_info] Authorization header present:", Boolean(authContext?.authorization));
      console.log("[get_patient_info] Bearer token present:", Boolean(bearerToken));
      console.log("[get_patient_info] clinicId parameter provided:", Boolean(clinicId));
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);
      console.log("[get_patient_info] ✅ Final resolved clinic_id:", resolvedClinicId);

      if (!resolvedClinicId) {
        return "Error: Unable to determine clinic_id. Please provide clinicId in the tool input, set CLINIC_ID in the environment, or ensure a valid JWT with clinicIds is provided.";
      }

      // First, find the patient by identifier (name, mobile, or ID)
      let patientQuery = `
        SELECT 
          pp."id",
          pp."first_name",
          pp."last_name",
          pp."middle_name",
          pp."mobile",
          pp."email",
          pp."gender",
          pp."age",
          pp."dob",
          pp."designation",
          a."line1",
          a."line2",
          a."city",
          a."state",
          a."country",
          a."pin"
        FROM "PatientProfile" pp
        LEFT JOIN "Address" a ON pp."addressId" = a."id"
        WHERE pp."id" = $1
           OR pp."mobile" = $1
           OR LOWER(pp."first_name") LIKE LOWER($2)
           OR LOWER(pp."last_name") LIKE LOWER($2)
        LIMIT 1
      `;

      const searchTerm = `%${patientIdentifier}%`;
      const patientResult = await executeQuery(patientQuery, [patientIdentifier, searchTerm]);

      if (patientResult.rows.length === 0) {
        return JSON.stringify({
          error: "Patient not found",
          message: `No patient found matching: ${patientIdentifier}. Please check the name, mobile number, or patient ID.`,
        });
      }

      const patient = patientResult.rows[0];
      const patientProfileId = patient.id;

      const patientInfo: any = {
        id: patient.id,
        name: `${patient.first_name} ${patient.middle_name || ""} ${patient.last_name || ""}`.trim(),
        mobile: patient.mobile,
        email: patient.email,
        gender: patient.gender,
        age: patient.age,
        dob: patient.dob,
        designation: patient.designation,
        address: patient.line1 ? {
          line1: patient.line1,
          line2: patient.line2,
          city: patient.city,
          state: patient.state,
          country: patient.country,
          pin: patient.pin,
        } : null,
      };

      // Get appointment history if requested
      if (includeHistory) {
        const historyQuery = `
          SELECT 
            ad."aid",
            ad."start_time",
            ad."end_time",
            ad."status",
            ad."service_type",
            ad."channel",
            pd."amount",
            pd."payment_status",
            pd."payment_type"
          FROM "AppointmentDetails" ad
          LEFT JOIN "PaymentDetails" pd ON ad."paymentDetailsPid" = pd."pid"
          WHERE ad."patientProfileId" = $1
            AND ad."clinic_id" = $2
          ORDER BY ad."start_time" DESC
          LIMIT 20
        `;

        const historyResult = await executeQuery(historyQuery, [patientProfileId, resolvedClinicId]);
        patientInfo.appointmentHistory = historyResult.rows.map((row: any) => ({
          appointmentId: row.aid,
          startTime: row.start_time,
          endTime: row.end_time,
          status: row.status,
          serviceType: row.service_type,
          channel: row.channel,
          payment: row.amount ? {
            amount: row.amount,
            status: row.payment_status,
            type: row.payment_type,
          } : null,
        }));
      }

      // Get prescriptions with symptoms, diagnosis, and medications if requested
      if (includePrescriptions) {
        const prescriptionQuery = `
          SELECT 
            p."rx_id",
            p."rx_url",
            p."visit_name",
            p."notes",
            p."privateNotes",
            p."followUp",
            p."created_at",
            re."id" as rx_entities_id
          FROM "Prescription" p
          LEFT JOIN "Rx_Entities" re ON p."rx_EntitiesId" = re."id"
          WHERE p."patientProfileId" = $1
            AND p."clinicId" = $2
          ORDER BY p."created_at" DESC
          LIMIT 10
        `;

        const prescriptionResult = await executeQuery(prescriptionQuery, [patientProfileId, resolvedClinicId]);
        
        const prescriptions = [];
        for (const rx of prescriptionResult.rows) {
          const rxId = rx.rx_entities_id;
          
          // Get symptoms
          const symptomsQuery = `SELECT "name", "properties" FROM "Symptoms" WHERE "rx_EntitiesId" = $1`;
          const symptomsResult = await executeQuery(symptomsQuery, [rxId]);
          
          // Get diagnosis
          const diagnosisQuery = `SELECT "name", "properties" FROM "Diagnosis" WHERE "rx_EntitiesId" = $1`;
          const diagnosisResult = await executeQuery(diagnosisQuery, [rxId]);
          
          // Get prescription medications
          const medsQuery = `
            SELECT 
              "name",
              "generic_name",
              "dosage_form",
              "dose",
              "frequency",
              "duration",
              "timing",
              "instruction",
              "tapering_dose"
            FROM "PrescriptionMedication"
            WHERE "rx_EntitiesId" = $1
          `;
          const medsResult = await executeQuery(medsQuery, [rxId]);
          
          // Get lab tests
          const labTestsQuery = `
            SELECT "name", "test_on", "testing_type", "repeat_on"
            FROM "LabTest"
            WHERE "rx_EntitiesId" = $1
          `;
          const labTestsResult = await executeQuery(labTestsQuery, [rxId]);
          
          // Get lab vitals
          const labVitalsQuery = `
            SELECT "name", "value", "unit", "date"
            FROM "LabVitals"
            WHERE "rx_EntitiesId" = $1
          `;
          const labVitalsResult = await executeQuery(labVitalsQuery, [rxId]);
          
          // Get vitals
          const vitalsQuery = `
            SELECT "name", "value", "unit", "date"
            FROM "Vitals"
            WHERE "rx_EntitiesId" = $1
          `;
          const vitalsResult = await executeQuery(vitalsQuery, [rxId]);
          
          // Get advices
          const advicesQuery = `SELECT "advices" FROM "Rx_Entities" WHERE "id" = $1`;
          const advicesResult = await executeQuery(advicesQuery, [rxId]);
          const advices = advicesResult.rows[0]?.advices || [];

          prescriptions.push({
            rxId: rx.rx_id,
            rxUrl: rx.rx_url,
            visitName: rx.visit_name,
            notes: rx.notes,
            privateNotes: rx.privateNotes,
            followUp: rx.followUp,
            createdAt: rx.created_at,
            symptoms: symptomsResult.rows.map((s: any) => ({
              name: s.name,
              properties: s.properties,
            })),
            diagnosis: diagnosisResult.rows.map((d: any) => ({
              name: d.name,
              properties: d.properties,
            })),
            medications: medsResult.rows.map((m: any) => ({
              name: m.name,
              genericName: m.generic_name,
              dosageForm: m.dosage_form,
              dose: m.dose,
              frequency: m.frequency,
              duration: m.duration,
              timing: m.timing,
              instruction: m.instruction,
              taperingDose: m.tapering_dose,
            })),
            labTests: labTestsResult.rows.map((lt: any) => ({
              name: lt.name,
              testOn: lt.test_on,
              testingType: lt.testing_type,
              repeatOn: lt.repeat_on,
            })),
            labVitals: labVitalsResult.rows.map((lv: any) => ({
              name: lv.name,
              value: lv.value,
              unit: lv.unit,
              date: lv.date,
            })),
            vitals: vitalsResult.rows.map((v: any) => ({
              name: v.name,
              value: v.value,
              unit: v.unit,
              date: v.date,
            })),
            advices: advices,
          });
        }
        
        patientInfo.prescriptions = prescriptions;
      }

      return JSON.stringify({
        patient: patientInfo,
        message: `Retrieved patient information for ${patientInfo.name} (${patientInfo.mobile})`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[get_patient_info] SQL query error:", errorMessage);
      console.error("[get_patient_info] Stack:", error instanceof Error ? error.stack : "n/a");

      return `Error fetching patient information: ${errorMessage}. Please verify your database connection and schema configuration.`;
    }
  },
});

