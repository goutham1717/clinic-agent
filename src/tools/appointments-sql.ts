import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getClinicId } from "../services/database";
import { getCurrentAuthContext } from "../services/graphql";

config();

/**
 * SQL-based appointment count tool
 * 
 * This tool queries the database directly using SQL.
 * 
 * NOTE: You'll need to provide the actual table names and column names
 * based on your database schema. Common assumptions:
 * - Table name: "appointments" or "appointment" or similar
 * - Columns: clinic_id, doctor_id, start_time, end_time, channel, status
 * 
 * Update the SQL queries below to match your actual schema.
 */

/**
 * Get appointment count for a given period
 * This is a template - update table/column names based on your schema
 */
async function getAppointmentCountSQL(
  clinicId: string,
  period: string,
  channel?: string,
  doctorId?: string
): Promise<{ count: number; appointments: any[] }> {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let startTime: Date;
  let endTime: Date;

  // Calculate date range based on period
  if (period === "today") {
    startTime = new Date(today);
    endTime = new Date(today);
    endTime.setHours(23, 59, 59, 999);
  } else if (period === "tomorrow") {
    startTime = new Date(today);
    startTime.setDate(startTime.getDate() + 1);
    endTime = new Date(startTime);
    endTime.setHours(23, 59, 59, 999);
  } else if (period === "this_week") {
    startTime = new Date(today);
    endTime = new Date(today);
    endTime.setDate(endTime.getDate() + 6);
    endTime.setHours(23, 59, 59, 999);
  } else if (period === "next_week") {
    startTime = new Date(today);
    startTime.setDate(startTime.getDate() + 7);
    endTime = new Date(startTime);
    endTime.setDate(endTime.getDate() + 6);
    endTime.setHours(23, 59, 59, 999);
  } else {
    throw new Error(`Invalid period: ${period}`);
  }

  // Build SQL query for appointments with patient info
  // Using Prisma schema: AppointmentDetails and PatientProfile models
  let query = `
    SELECT 
      a."aid",
      a."start_time",
      a."end_time",
      a."channel",
      a."status",
      a."service_type",
      pp."first_name",
      pp."last_name",
      pp."mobile"
    FROM "AppointmentDetails" a
    LEFT JOIN "PatientProfile" pp ON a."patientProfileId" = pp."id"
    WHERE a."clinic_id" = $1
      AND a."start_time" >= $2
      AND a."start_time" <= $3
  `;

  const params: any[] = [clinicId, startTime.toISOString(), endTime.toISOString()];

  // Add doctor filter if provided
  if (doctorId) {
    query += ` AND a."doctor_id" = $${params.length + 1}`;
    params.push(doctorId);
  }

  // Add channel filter if provided
  // Channel enum: Offline, Online
  if (channel && channel !== "ALL" && channel !== "Offline") {
    query += ` AND a."channel" = $${params.length + 1}`;
    params.push(channel);
  }

  // Add status filter (exclude cancelled appointments)
  // AppointmentStatus enum: BK, CK, OG, CMNP, CN, CM, AP, CND
  // Cancelled statuses: CN, CND, CMNP
  query += ` AND a."status" NOT IN ('CN', 'CND', 'CMNP')`;

  query += ` ORDER BY a."start_time" ASC LIMIT 100`;

  console.log("[get_appointment_count] SQL Query:", query);
  console.log("[get_appointment_count] Parameters:", params);

  const result = await executeQuery(query, params);

  const count = result.rowCount || 0;
  const appointments = result.rows.slice(0, 10).map((row: any) => ({
    aid: row.aid,
    start_time: row.start_time,
    end_time: row.end_time,
    channel: row.channel,
    status: row.status,
    service_type: row.service_type,
    patientProfile: {
      first_name: row.first_name,
      last_name: row.last_name,
      mobile: row.mobile,
    },
  }));

  return { count, appointments };
}

export const getAppointmentCountToolSQL = new DynamicStructuredTool({
  name: "get_appointment_count",
  description: `CRITICAL: Use this tool whenever the user asks about appointments, appointment counts, or scheduling information.

  ALWAYS use this tool when the user asks questions like:
  - "How many appointments do I have today/tomorrow/this week?"
  - "What's my appointment count?"
  - "Show me my appointments"
  - "How many patients am I seeing today?"
  - Any question about appointment numbers, counts, or scheduling

  This tool queries the clinic's database directly using SQL to get real-time appointment data. You MUST use this tool - never guess or make up appointment numbers.

  Parameters:
  - period: REQUIRED. One of: "today", "tomorrow", "this_week", "next_week", or "custom"
  - clinicId: Optional. Defaults to CLINIC_ID from environment. The clinic identifier.
  - channel: Optional. Filter by channel: "ALL" (default), "Offline", "Online"
  - doctorId: Optional. Filter by specific doctor ID for detailed appointment list
  - startDate/endDate: Required only if period is "custom"`,
  schema: z.object({
    period: z.enum(["today", "tomorrow", "this_week", "next_week", "custom"]).describe(
      "Time period: 'today', 'tomorrow', 'this_week', 'next_week', or 'custom'"
    ),
    startDate: z.string().optional().describe(
      "Start date in ISO format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ). Required if period is 'custom'"
    ),
    endDate: z.string().optional().describe(
      "End date in ISO format (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ssZ). Required if period is 'custom'"
    ),
    clinicId: z.string().optional().describe(
      "Optional: Clinic ID. If not provided, will use CLINIC_ID from environment variables or extract from JWT token"
    ),
    channel: z.string().optional().describe(
      "Optional: Appointment channel filter (e.g., 'ALL', 'Offline', 'Online'). Defaults to 'ALL'"
    ),
    doctorId: z.string().optional().describe(
      "Optional: Filter by specific doctor ID. If provided, will return detailed appointment list"
    ),
  }),
  func: async ({ period, startDate, endDate, clinicId, channel, doctorId }) => {
    console.log("[get_appointment_count] Invoked with args:", {
      period,
      startDate,
      endDate,
      clinicId,
      channel,
      doctorId,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);
      console.log("[get_appointment_count] Resolved clinic_id:", resolvedClinicId);

      if (!resolvedClinicId) {
        return "Error: Unable to determine clinic_id. Please provide clinicId in the tool input, set CLINIC_ID in the environment, or ensure a valid JWT with clinicIds is provided.";
      }

      const channelParam = channel || "ALL";

      // Handle custom date range
      if (period === "custom") {
        if (!startDate || !endDate) {
          return "Error: startDate and endDate are required when period is 'custom'";
        }
        
        const startTime = new Date(startDate);
        const endTime = new Date(endDate);
        
        // Build custom query using Prisma schema
        let query = `
          SELECT 
            a."aid",
            a."start_time",
            a."end_time",
            a."channel",
            a."status",
            a."service_type",
            pp."first_name",
            pp."last_name",
            pp."mobile"
          FROM "AppointmentDetails" a
          LEFT JOIN "PatientProfile" pp ON a."patientProfileId" = pp."id"
          WHERE a."clinic_id" = $1
            AND a."start_time" >= $2
            AND a."start_time" <= $3
        `;

        const params: any[] = [resolvedClinicId, startTime.toISOString(), endTime.toISOString()];

        if (doctorId) {
          query += ` AND a."doctor_id" = $${params.length + 1}`;
          params.push(doctorId);
        }

        if (channelParam !== "ALL" && channelParam !== "Offline") {
          query += ` AND a."channel" = $${params.length + 1}`;
          params.push(channelParam);
        }

        query += ` AND a."status" NOT IN ('CN', 'CND', 'CMNP')`;
        query += ` ORDER BY a."start_time" ASC LIMIT 100`;

        const result = await executeQuery(query, params);
        const count = result.rowCount || 0;
        const appointments = result.rows.slice(0, 10).map((row: any) => ({
          aid: row.aid,
          start_time: row.start_time,
          end_time: row.end_time,
          channel: row.channel,
          status: row.status,
          service_type: row.service_type,
          patientProfile: {
            first_name: row.first_name,
            last_name: row.last_name,
            mobile: row.mobile,
          },
        }));

        return JSON.stringify({
          period,
          count,
          channel: channelParam,
          dateRange: `${startDate} to ${endDate}`,
          appointments,
          message: `You have ${count} appointment${count !== 1 ? "s" : ""} for the specified date range${channelParam !== "ALL" ? ` via ${channelParam}` : ""}`,
        });
      }

      // Use the standard period-based query
      const { count, appointments } = await getAppointmentCountSQL(
        resolvedClinicId,
        period,
        channelParam,
        doctorId
      );

      return JSON.stringify({
        period,
        count,
        channel: channelParam,
        appointments,
        message: `You have ${count} appointment${count !== 1 ? "s" : ""} ${period === "today" ? "today" : period === "tomorrow" ? "tomorrow" : period === "this_week" ? "this week" : period === "next_week" ? "next week" : `for ${period.replace("_", " ")}`}${channelParam !== "ALL" ? ` via ${channelParam}` : ""}`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[get_appointment_count] SQL query error:", errorMessage);
      console.error("[get_appointment_count] Stack:", error instanceof Error ? error.stack : "n/a");

      // Return 0 if no data found (common SQL scenario)
      if (errorMessage.toLowerCase().includes("does not exist") || 
          errorMessage.toLowerCase().includes("relation") ||
          errorMessage.toLowerCase().includes("table")) {
        return JSON.stringify({
          period,
          count: 0,
          channel: channel || "ALL",
          message: `Database table or column not found. Please verify the table name and column names match your schema. Error: ${errorMessage}`,
        });
      }

      return `Error fetching appointment count: ${errorMessage}. Please verify your database connection and schema configuration.`;
    }
  },
});

