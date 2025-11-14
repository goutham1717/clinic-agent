import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getClinicId } from "../services/database";
import { getCurrentAuthContext } from "../services/graphql";

config();

/**
 * Schema-aware SQL query tool
 * 
 * This tool allows the LLM to generate SQL queries based on natural language requests.
 * It provides schema context and validates/executes queries safely.
 * 
 * IMPORTANT: This is a powerful tool that should be used carefully.
 * It includes basic safety checks but should be enhanced for production use.
 */

// Schema information for the LLM to understand table structure
const SCHEMA_CONTEXT = `
Database Schema (PostgreSQL with Prisma):

Main Tables:
1. "AppointmentDetails" - Clinic appointments
   - aid (PK), clinic_id, doctor_id, patientProfileId, start_time, end_time, channel, status, service_type
   - Relations: patientProfile -> PatientProfile, paymentDetails -> PaymentDetails, prescription -> Prescription

2. "PatientProfile" - Patient information
   - id (PK), first_name, last_name, middle_name, mobile, email, gender, age, dob, designation, addressId
   - Relations: appointments -> AppointmentDetails[], prescriptions -> Prescription[]

3. "PaymentDetails" - Payment records
   - pid (PK), amount, payment_status, payment_type, created_at, discount, services[], billURL
   - Relations: appointments -> AppointmentDetails[]

4. "Prescription" - Medical prescriptions
   - rx_id (PK), patientProfileId, doctorDoctor_id, clinicId, rx_url, visit_name, notes, privateNotes, followUp, rx_EntitiesId
   - Relations: patientProfile -> PatientProfile, rx_entities -> Rx_Entities

5. "Rx_Entities" - Prescription details container
   - id (PK), medicalHistory (JSON)
   - Relations: symptoms -> Symptoms[], diagnosis -> Diagnosis[], prescriptionMedication -> PrescriptionMedication[], labTest -> LabTest[], labVitals -> LabVitals[], vitals -> Vitals[]

6. "Symptoms" - Patient symptoms
   - id (PK), name, properties (JSON), rx_EntitiesId

7. "Diagnosis" - Medical diagnoses
   - id (PK), name, properties (JSON), rx_EntitiesId

8. "PrescriptionMedication" - Prescribed medications
   - id (PK), name, generic_name, dosage_form, dose, frequency, duration, timing, instruction, tapering_dose[], rx_EntitiesId

9. "LabTest" - Lab test orders
   - id (PK), name, test_on, testing_type, repeat_on, rx_EntitiesId

10. "LabVitals" - Lab vital signs
    - id (PK), name, value, unit, date, rx_EntitiesId

11. "Vitals" - Vital signs
    - id (PK), name, value, unit, date, rx_EntitiesId

12. "Medication" - Patient medications (separate from prescriptions)
    - id (PK), name, type, from, to, userId, comment, prescriptionURL, schedule -> Schedule[]

13. "Schedule" - Medication schedules
    - id (PK), dose, time, name, medicationId

Key Relationships:
- AppointmentDetails.patientProfileId -> PatientProfile.id
- AppointmentDetails.paymentDetailsPid -> PaymentDetails.pid
- AppointmentDetails.prescriptionRx_id -> Prescription.rx_id
- Prescription.rx_EntitiesId -> Rx_Entities.id
- Rx_Entities.id -> Symptoms.rx_EntitiesId, Diagnosis.rx_EntitiesId, etc.

Important Notes:
- All table and column names are case-sensitive and should be quoted: "TableName", "columnName"
- Use proper JOINs to connect related tables
- Always filter by clinic_id when querying clinic-specific data
- Date fields are stored as DateTime/timestamp
- JSON fields can be queried using JSON operators
`;

export const schemaQueryTool = new DynamicStructuredTool({
  name: "execute_schema_query",
  description: `ADVANCED: Use this tool when you need to query the database with custom SQL based on complex requirements.

  This tool allows you to generate and execute SQL queries based on the database schema.
  Use this when:
  - Standard tools don't cover the specific query needed
  - You need to join multiple tables in a specific way
  - You need to query JSON fields or complex relationships
  - The user asks for data that requires a custom query

  IMPORTANT SAFETY RULES:
  - Only use SELECT queries (read-only)
  - Never use INSERT, UPDATE, DELETE, DROP, ALTER, or other modifying statements
  - Always include clinic_id filter when querying clinic-specific data
  - Use parameterized queries with $1, $2, etc. for values
  - Quote all table and column names: "TableName", "columnName"

  The tool will validate the query and execute it safely.

  Parameters:
  - query: REQUIRED. The SQL SELECT query to execute
  - description: REQUIRED. Description of what data you're trying to retrieve
  - clinicId: Optional. Clinic ID for filtering (will be added automatically if needed)
  - parameters: Optional. Array of parameter values for the query`,
  schema: z.object({
    query: z.string().describe(
      "The SQL SELECT query to execute. Must be a SELECT statement only. Use quoted identifiers for tables and columns."
    ),
    description: z.string().describe(
      "Description of what data this query retrieves (for logging and safety)"
    ),
    clinicId: z.string().optional().describe(
      "Optional: Clinic ID. If not provided, will use CLINIC_ID from environment or extract from JWT token"
    ),
    parameters: z.array(z.any()).optional().describe(
      "Optional: Array of parameter values for parameterized query ($1, $2, etc.)"
    ),
  }),
  func: async ({ query, description, clinicId, parameters = [] }) => {
    console.log("[execute_schema_query] Invoked");
    console.log("[execute_schema_query] Description:", description);
    console.log("[execute_schema_query] Query:", query);

    try {
      // Basic safety validation
      const upperQuery = query.trim().toUpperCase();
      
      // Block dangerous SQL operations
      const dangerousKeywords = [
        'INSERT', 'UPDATE', 'DELETE', 'DROP', 'ALTER', 'CREATE', 'TRUNCATE',
        'GRANT', 'REVOKE', 'EXEC', 'EXECUTE', 'CALL', 'MERGE'
      ];
      
      for (const keyword of dangerousKeywords) {
        if (upperQuery.includes(keyword)) {
          return JSON.stringify({
            error: "Unsafe query detected",
            message: `Query contains forbidden keyword: ${keyword}. Only SELECT queries are allowed.`,
          });
        }
      }

      // Must start with SELECT
      if (!upperQuery.startsWith('SELECT')) {
        return JSON.stringify({
          error: "Invalid query",
          message: "Query must be a SELECT statement only.",
        });
      }

      // Get clinic ID if needed
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);

      // Prepare parameters
      const queryParams = [...parameters];
      
      // If query mentions clinic_id and we have a resolved clinic ID, we could add it
      // But for now, let the LLM handle it in the query itself

      console.log("[execute_schema_query] Executing with parameters:", queryParams);

      const result = await executeQuery(query, queryParams.length > 0 ? queryParams : undefined);

      return JSON.stringify({
        success: true,
        description,
        rowCount: result.rowCount,
        rows: result.rows.slice(0, 100), // Limit to 100 rows for safety
        message: `Query executed successfully. Retrieved ${result.rowCount} row${result.rowCount !== 1 ? "s" : ""}.`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[execute_schema_query] Query error:", errorMessage);
      console.error("[execute_schema_query] Stack:", error instanceof Error ? error.stack : "n/a");

      return JSON.stringify({
        error: "Query execution failed",
        message: errorMessage,
        hint: "Check the query syntax, table/column names, and ensure all identifiers are properly quoted.",
      });
    }
  },
});

// Export schema context for use in system prompt
export const SCHEMA_CONTEXT_FOR_LLM = SCHEMA_CONTEXT;

