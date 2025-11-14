import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getClinicId, getDoctorId } from "../services/database";
import { executeQuery as executeGraphQLQuery, getCurrentAuthContext } from "../services/graphql";

config();

/**
 * GraphQL mutation for booking an appointment
 * This uses the bookAppointment mutation which includes SMS/WhatsApp notifications
 */
const BOOK_APPOINTMENT_MUTATION = `
  mutation BookAppointment($appointmentInput: AppointmentDetailsDTO!) {
    bookAppointment(appointmentInput: $appointmentInput) {
      aid
      start_time
      end_time
      channel
      status
      service_type
      patientProfile {
        first_name
        last_name
        mobile
      }
    }
  }
`;

/**
 * Create a new appointment for an existing patient
 */
export const createAppointmentTool = new DynamicStructuredTool({
  name: "create_appointment",
  description: `Use this tool to create a new appointment for an existing patient.

  ALWAYS use this tool when the user asks to:
  - "Create an appointment for [patient]"
  - "Book an appointment for [patient]"
  - "Schedule an appointment for [patient]"
  - "Add an appointment for [patient]"

  This tool uses the GraphQL bookAppointment mutation which:
  - Creates the appointment in the database
  - Automatically sends SMS notifications to the patient
  - Automatically sends WhatsApp notifications to the patient
  - Handles all business logic and validations

  Parameters:
  - patientProfileId: REQUIRED. The patient's profile ID (can be found using get_patient_info)
  - doctorId: Optional. The doctor's ID (will be extracted from JWT token if not provided)
  - startTime: REQUIRED. Appointment start time in ISO format (YYYY-MM-DDTHH:mm:ssZ)
  - serviceType: REQUIRED. Type of service (e.g., "Consultation", "Follow-up", "Checkup")
  - channel: Optional. Appointment channel: "Offline" (default) or "Online"
  - status: Optional. Initial status: "BK" (default - Booked)
  - duration: Optional. Appointment duration in minutes (default: 15)
  - clinicId: Optional. Clinic ID (will be extracted from JWT if not provided)
  
  Note: 
  - Patient age and dob are automatically fetched from patient profile and included in the mutation
  - Doctor ID is automatically extracted from JWT token if not provided`,
  schema: z.object({
    patientProfileId: z.string().describe("The patient's profile ID (required)"),
    doctorId: z.string().optional().describe("The doctor's ID (optional - will be extracted from JWT token if not provided)"),
    startTime: z.string().describe("Appointment start time in ISO format (YYYY-MM-DDTHH:mm:ssZ)"),
    serviceType: z.string().describe("Type of service (e.g., 'Consultation', 'Follow-up', 'Checkup')"),
    channel: z.enum(["Offline", "Online"]).optional().describe("Appointment channel (default: 'Offline')"),
    status: z.enum(["BK", "CK", "OG", "CMNP", "CN", "CM", "AP", "CND"]).optional().describe("Initial appointment status (default: 'BK' - Booked)"),
    duration: z
      .number()
      .min(1, "Duration must be at least 1 minute")
      .max(480, "Duration must be less than 8 hours")
      .optional()
      .describe("Appointment duration in minutes (default: 15)"),
    clinicId: z.string().optional().describe("Optional: Clinic ID. If not provided, will be extracted from JWT token"),
  }),
  func: async ({ patientProfileId, doctorId, startTime, serviceType, channel = "Offline", status = "BK", duration, clinicId }) => {
    console.log("[create_appointment] Invoked with args:", {
      patientProfileId,
      doctorId,
      startTime,
      serviceType,
      channel,
      status,
      duration,
      clinicId,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);
      console.log("[create_appointment] Resolved clinic_id:", resolvedClinicId);

      if (!resolvedClinicId) {
        return JSON.stringify({
          error: "Missing clinic_id",
          message: "Unable to determine clinic_id. Please provide clinicId or ensure a valid JWT with clinicIds is provided.",
        });
      }

      // Get doctor ID from token if not provided
      const resolvedDoctorId = doctorId || getDoctorId(bearerToken);
      console.log("[create_appointment] Resolved doctor_id:", resolvedDoctorId);

      if (!resolvedDoctorId) {
        return JSON.stringify({
          error: "Missing doctor_id",
          message: "Unable to determine doctor_id. Please provide doctorId parameter or ensure a valid JWT token with doctor information is provided.",
        });
      }

      // Validate patient exists using SQL (quick check)
      const patientCheck = await executeQuery(
        `SELECT "id", "first_name", "last_name" FROM "PatientProfile" WHERE "id" = $1`,
        [patientProfileId]
      );

      if (patientCheck.rows.length === 0) {
        return JSON.stringify({
          error: "Patient not found",
          message: `Patient with ID ${patientProfileId} does not exist. Please verify the patient ID.`,
        });
      }

      const patient = patientCheck.rows[0];

      // Get patient details to include age/dob if needed for AppointmentDetailsDTO
      // Based on AppointmentDetailsDTO structure:
      // Required: clinic_id, doctor_id, patientProfileId, channel, service_type, status
      // Optional: age, dob, start_Time, duration, aid
      const patientDetails = await executeQuery(
        `SELECT "age", "dob" FROM "PatientProfile" WHERE "id" = $1`,
        [patientProfileId]
      );

      const patientAge = patientDetails.rows[0]?.age;
      const patientDob = patientDetails.rows[0]?.dob;

      // Build AppointmentDetailsDTO input (matching GraphQL schema exactly)
      const resolvedDuration = typeof duration === "number" && Number.isFinite(duration) ? duration : 15;

      const appointmentInput: any = {
        clinic_id: resolvedClinicId,
        doctor_id: resolvedDoctorId,
        patientProfileId: patientProfileId,
        channel: channel,
        service_type: serviceType,
        status: status,
        duration: resolvedDuration,
      };

      // Add optional fields only if they have values
      if (startTime) {
        appointmentInput.start_Time = new Date(startTime).toISOString();
      }

      if (patientAge) {
        appointmentInput.age = patientAge;
      }

      if (patientDob) {
        appointmentInput.dob = new Date(patientDob).toISOString();
      }

      console.log("[create_appointment] Calling GraphQL bookAppointment mutation with input:", appointmentInput);

      const result = await executeGraphQLQuery<{
        bookAppointment: {
          aid: string;
          start_time: string;
          end_time: string;
          channel: string;
          status: string;
          service_type: string;
          patientProfile: {
            first_name: string;
            last_name: string;
            mobile: string;
          };
        };
      }>(BOOK_APPOINTMENT_MUTATION, {
        appointmentInput,
      });

      const appointment = result.bookAppointment;

      return JSON.stringify({
        success: true,
        appointment: {
          appointmentId: appointment.aid,
          patientName: `${appointment.patientProfile.first_name} ${appointment.patientProfile.last_name}`,
          patientMobile: appointment.patientProfile.mobile,
          startTime: appointment.start_time,
          endTime: appointment.end_time,
          serviceType: appointment.service_type,
          channel: appointment.channel,
          status: appointment.status,
        },
        message: `Successfully created appointment for ${appointment.patientProfile.first_name} ${appointment.patientProfile.last_name} on ${new Date(startTime).toLocaleString()}. SMS and WhatsApp notifications have been sent.`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[create_appointment] Error:", errorMessage);
      
      // Check if it's a GraphQL error
      if (error instanceof Error && (error as any).response) {
        const graphqlError = (error as any).response.errors?.[0];
        if (graphqlError) {
          return JSON.stringify({
            error: "Failed to create appointment",
            message: graphqlError.message || errorMessage,
            details: graphqlError,
          });
        }
      }

      return JSON.stringify({
        error: "Failed to create appointment",
        message: errorMessage,
      });
    }
  },
});

/**
 * Update an existing appointment
 */
export const updateAppointmentTool = new DynamicStructuredTool({
  name: "update_appointment",
  description: `Use this tool to update an existing appointment.

  ALWAYS use this tool when the user asks to:
  - "Update appointment [appointment_id]"
  - "Change appointment time for [appointment_id]"
  - "Reschedule appointment [appointment_id]"
  - "Modify appointment [appointment_id]"

  This tool updates an existing appointment record in the database.

  Parameters:
  - appointmentId: REQUIRED. The appointment ID (aid)
  - startTime: Optional. New start time in ISO format
  - endTime: Optional. New end time in ISO format
  - status: Optional. New status (BK, CK, OG, CMNP, CN, CM, AP, CND)
  - serviceType: Optional. New service type
  - channel: Optional. New channel (Offline or Online)
  - clinicId: Optional. Clinic ID (will be extracted from JWT if not provided)`,
  schema: z.object({
    appointmentId: z.string().describe("The appointment ID (aid) to update"),
    startTime: z.string().optional().describe("New start time in ISO format (YYYY-MM-DDTHH:mm:ssZ)"),
    endTime: z.string().optional().describe("New end time in ISO format (YYYY-MM-DDTHH:mm:ssZ)"),
    status: z.enum(["BK", "CK", "OG", "CMNP", "CN", "CM", "AP", "CND"]).optional().describe("New appointment status"),
    serviceType: z.string().optional().describe("New service type"),
    channel: z.enum(["Offline", "Online"]).optional().describe("New appointment channel"),
    clinicId: z.string().optional().describe("Optional: Clinic ID. If not provided, will be extracted from JWT token"),
  }),
  func: async ({ appointmentId, startTime, endTime, status, serviceType, channel, clinicId }) => {
    console.log("[update_appointment] Invoked with args:", {
      appointmentId,
      startTime,
      endTime,
      status,
      serviceType,
      channel,
      clinicId,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);

      // Check if appointment exists
      const checkQuery = `
        SELECT 
          ad."aid",
          ad."start_time",
          ad."end_time",
          ad."status",
          ad."service_type",
          ad."channel",
          pp."first_name",
          pp."last_name"
        FROM "AppointmentDetails" ad
        LEFT JOIN "PatientProfile" pp ON ad."patientProfileId" = pp."id"
        WHERE ad."aid" = $1
          ${resolvedClinicId ? `AND ad."clinic_id" = $2` : ''}
      `;

      const checkParams = resolvedClinicId ? [appointmentId, resolvedClinicId] : [appointmentId];
      const checkResult = await executeQuery(checkQuery, checkParams);

      if (checkResult.rows.length === 0) {
        return JSON.stringify({
          error: "Appointment not found",
          message: `Appointment with ID ${appointmentId} not found. Please verify the appointment ID.`,
        });
      }

      const existingAppointment = checkResult.rows[0];

      // Build update query dynamically based on provided fields
      const updates: string[] = [];
      const params: any[] = [];
      let paramIndex = 1;

      if (startTime) {
        updates.push(`"start_time" = $${paramIndex++}`);
        params.push(new Date(startTime).toISOString());
      }

      if (endTime) {
        updates.push(`"end_time" = $${paramIndex++}`);
        params.push(new Date(endTime).toISOString());
      }

      if (status) {
        updates.push(`"status" = $${paramIndex++}`);
        params.push(status);
      }

      if (serviceType) {
        updates.push(`"service_type" = $${paramIndex++}`);
        params.push(serviceType);
      }

      if (channel) {
        updates.push(`"channel" = $${paramIndex++}`);
        params.push(channel);
      }

      if (updates.length === 0) {
        return JSON.stringify({
          error: "No updates provided",
          message: "Please provide at least one field to update (startTime, endTime, status, serviceType, or channel).",
        });
      }

      // Always update the updatedAt timestamp
      updates.push(`"updatedAt" = NOW()`);

      params.push(appointmentId);
      if (resolvedClinicId) {
        params.push(resolvedClinicId);
      }

      const updateQuery = `
        UPDATE "AppointmentDetails"
        SET ${updates.join(", ")}
        WHERE "aid" = $${paramIndex++}
          ${resolvedClinicId ? `AND "clinic_id" = $${paramIndex}` : ''}
        RETURNING "aid", "start_time", "end_time", "status", "service_type", "channel"
      `;

      const result = await executeQuery(updateQuery, params);
      const updatedAppointment = result.rows[0];

      return JSON.stringify({
        success: true,
        appointment: {
          appointmentId: updatedAppointment.aid,
          patientName: `${existingAppointment.first_name} ${existingAppointment.last_name}`,
          startTime: updatedAppointment.start_time,
          endTime: updatedAppointment.end_time,
          status: updatedAppointment.status,
          serviceType: updatedAppointment.service_type,
          channel: updatedAppointment.channel,
        },
        message: `Successfully updated appointment ${appointmentId} for ${existingAppointment.first_name} ${existingAppointment.last_name}`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[update_appointment] Error:", errorMessage);
      return JSON.stringify({
        error: "Failed to update appointment",
        message: errorMessage,
      });
    }
  },
});

/**
 * Delete/Cancel an appointment
 */
export const deleteAppointmentTool = new DynamicStructuredTool({
  name: "delete_appointment",
  description: `Use this tool to delete or cancel an appointment.

  ALWAYS use this tool when the user asks to:
  - "Delete appointment [appointment_id]"
  - "Cancel appointment [appointment_id]"
  - "Remove appointment [appointment_id]"

  IMPORTANT: This tool actually deletes the appointment from the database. 
  If you want to mark it as cancelled instead, use update_appointment with status="CN".

  Parameters:
  - appointmentId: REQUIRED. The appointment ID (aid) to delete
  - clinicId: Optional. Clinic ID (will be extracted from JWT if not provided)
  - cancelInstead: Optional. If true, marks as cancelled (CN) instead of deleting (default: false)`,
  schema: z.object({
    appointmentId: z.string().describe("The appointment ID (aid) to delete"),
    clinicId: z.string().optional().describe("Optional: Clinic ID. If not provided, will be extracted from JWT token"),
    cancelInstead: z.boolean().optional().describe("If true, marks appointment as cancelled instead of deleting (default: false)"),
  }),
  func: async ({ appointmentId, clinicId, cancelInstead = false }) => {
    console.log("[delete_appointment] Invoked with args:", {
      appointmentId,
      clinicId,
      cancelInstead,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);

      // Check if appointment exists and get patient info
      const checkQuery = `
        SELECT 
          ad."aid",
          ad."start_time",
          pp."first_name",
          pp."last_name"
        FROM "AppointmentDetails" ad
        LEFT JOIN "PatientProfile" pp ON ad."patientProfileId" = pp."id"
        WHERE ad."aid" = $1
          ${resolvedClinicId ? `AND ad."clinic_id" = $2` : ''}
      `;

      const checkParams = resolvedClinicId ? [appointmentId, resolvedClinicId] : [appointmentId];
      const checkResult = await executeQuery(checkQuery, checkParams);

      if (checkResult.rows.length === 0) {
        return JSON.stringify({
          error: "Appointment not found",
          message: `Appointment with ID ${appointmentId} not found. Please verify the appointment ID.`,
        });
      }

      const appointment = checkResult.rows[0];

      if (cancelInstead) {
        // Mark as cancelled instead of deleting
        const updateQuery = `
          UPDATE "AppointmentDetails"
          SET "status" = 'CN', "updatedAt" = NOW()
          WHERE "aid" = $1
            ${resolvedClinicId ? `AND "clinic_id" = $2` : ''}
          RETURNING "aid", "status"
        `;

        const result = await executeQuery(updateQuery, checkParams);
        
        return JSON.stringify({
          success: true,
          action: "cancelled",
          appointmentId: result.rows[0].aid,
          patientName: `${appointment.first_name} ${appointment.last_name}`,
          message: `Successfully cancelled appointment ${appointmentId} for ${appointment.first_name} ${appointment.last_name}`,
        });
      } else {
        // Actually delete the appointment
        const deleteQuery = `
          DELETE FROM "AppointmentDetails"
          WHERE "aid" = $1
            ${resolvedClinicId ? `AND "clinic_id" = $2` : ''}
          RETURNING "aid"
        `;

        const result = await executeQuery(deleteQuery, checkParams);

        if (result.rowCount === 0) {
          return JSON.stringify({
            error: "Failed to delete",
            message: "Appointment could not be deleted. It may have already been deleted.",
          });
        }

        return JSON.stringify({
          success: true,
          action: "deleted",
          appointmentId,
          patientName: `${appointment.first_name} ${appointment.last_name}`,
          message: `Successfully deleted appointment ${appointmentId} for ${appointment.first_name} ${appointment.last_name}`,
        });
      }
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[delete_appointment] Error:", errorMessage);
      return JSON.stringify({
        error: "Failed to delete appointment",
        message: errorMessage,
      });
    }
  },
});

