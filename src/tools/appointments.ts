import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getCurrentAuthContext } from "../services/graphql";

config();

/**
 * GraphQL query for getAppointmentCount
 * Based on the actual schema: getAppointmentCount(clinic_id: String!, duration: String!, channel: String!)
 * Returns: Array<AppointmentCount> where AppointmentCount has { appointmentcount: Float, day: DateTime }
 */
const GET_APPOINTMENT_COUNT_QUERY = `
  query GetAppointmentCount($clinic_id: String!, $duration: String!, $channel: String!) {
    getAppointmentCount(clinic_id: $clinic_id, duration: $duration, channel: $channel) {
      appointmentcount
      day
    }
  }
`;

/**
 * GraphQL query for getAppointments (for detailed appointment list)
 * Based on the actual schema: getAppointments(clinic_id: String!, doctor_id: String!, startTime: String!, endTime: String!)
 */
const GET_APPOINTMENTS_QUERY = `
  query GetAppointments($clinic_id: String!, $doctor_id: String!, $startTime: String!, $endTime: String!) {
    getAppointments(clinic_id: $clinic_id, doctor_id: $doctor_id, startTime: $startTime, endTime: $endTime) {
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
 * Get default clinic_id from environment or use provided one.
 * If not available, attempt to decode it from the JWT token (clinicIds array).
 */
function getClinicId(clinicId?: string, authToken?: string): string {
  if (clinicId && clinicId.trim()) {
    return clinicId.trim();
  }

  const envClinicId = process.env.CLINIC_ID;
  if (envClinicId && envClinicId.trim()) {
    return envClinicId.trim();
  }

  const token = authToken?.trim() || process.env.GRAPHQL_TOKEN;
  if (!token) {
    return "";
  }

  try {
    console.log("[get_appointment_count] Decoding clinic ID from token:", token);

    const [, payloadPart] = token.split(".");
    if (!payloadPart) {
      return "";
    }

    // Support base64url encoding
    const normalizedPayload = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload =
      normalizedPayload + "=".repeat((4 - (normalizedPayload.length % 4)) % 4);
    const decoded = Buffer.from(paddedPayload, "base64").toString("utf8");
    const payload = JSON.parse(decoded);

    console.log("[get_appointment_count] Decoded JWT payload:", payload);

    if (payload?.clinicIds && Array.isArray(payload.clinicIds) && payload.clinicIds.length > 0) {
      return payload.clinicIds[0];
    }

    if (payload?.clinicId && typeof payload.clinicId === "string") {
      return payload.clinicId;
    }
  } catch (error) {
    console.warn("Failed to decode clinic ID from GRAPHQL_TOKEN:", error);
  }

  return "";
}

/**
 * Map period to duration string expected by GraphQL API
 * Duration options based on schema: likely "today", "tomorrow", "week", "month", etc.
 */
function mapPeriodToDuration(period: string): string {
  switch (period) {
    case "today":
      return "today";
    case "tomorrow":
      return "tomorrow";
    case "this_week":
      return "week";
    case "next_week":
      return "next_week";
    case "custom":
      return "custom";
    default:
      return period;
  }
}

export const getAppointmentCountTool = new DynamicStructuredTool({
  name: "get_appointment_count",
  description: `CRITICAL: Use this tool whenever the user asks about appointments, appointment counts, or scheduling information.
  
  ALWAYS use this tool when the user asks questions like:
  - "How many appointments do I have today/tomorrow/this week?"
  - "What's my appointment count?"
  - "Show me my appointments"
  - "How many patients am I seeing today?"
  - Any question about appointment numbers, counts, or scheduling
  
  This tool queries the clinic's GraphQL API to get real-time appointment data. You MUST use this tool - never guess or make up appointment numbers.
  
  Parameters:
  - period: REQUIRED. One of: "today", "tomorrow", "this_week", "next_week", or "custom"
  - clinicId: Optional. Defaults to CLINIC_ID from environment. The clinic identifier.
  - channel: Optional. Filter by channel: "Offline" (default), "ONLINE", "WALKIN", "PHONE"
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
      "Optional: Clinic ID. If not provided, will use CLINIC_ID from environment variables"
    ),
    channel: z.string().optional().describe(
      "Optional: Appointment channel filter (e.g.,  'Online', 'Offline'). Defaults to 'Offline'"
    ),
    doctorId: z.string().optional().describe(
      "Optional: Filter by specific doctor ID. If provided, will use getAppointments query for detailed results"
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
      console.log("[get_appointment_count] Authorization header in use:", authHeader);

      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      const clinic_id = getClinicId(clinicId, bearerToken);
      console.log("[get_appointment_count] Resolved clinic_id:", clinic_id);

      if (!clinic_id) {
        console.error("[get_appointment_count] Missing clinic_id. Environment CLINIC_ID:", process.env.CLINIC_ID ? "set" : "unset");
        console.error("[get_appointment_count] GRAPHQL_TOKEN present:", Boolean(process.env.GRAPHQL_TOKEN));
        console.error("[get_appointment_count] GRAPHQL_COOKIE present:", Boolean(process.env.GRAPHQL_COOKIE));
        return "Error: Unable to determine clinic_id. Please provide clinicId in the tool input, set CLINIC_ID in the environment, or ensure GRAPHQL_TOKEN contains clinicIds.";
      }

      const channelParam = channel || "Offline";
      const duration = mapPeriodToDuration(period);

      console.log("[get_appointment_count] Using parameters:", {
        clinic_id,
        channel: channelParam,
        duration,
      });

      // If doctorId is provided, use getAppointments for detailed results
      if (doctorId) {
        let startTime: string;
        let endTime: string;

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        if (period === "today") {
          startTime = today.toISOString();
          const todayEnd = new Date(today);
          todayEnd.setHours(23, 59, 59, 999);
          endTime = todayEnd.toISOString();
        } else if (period === "tomorrow") {
          const tomorrow = new Date(today);
          tomorrow.setDate(tomorrow.getDate() + 1);
          startTime = tomorrow.toISOString();
          const tomorrowEnd = new Date(tomorrow);
          tomorrowEnd.setHours(23, 59, 59, 999);
          endTime = tomorrowEnd.toISOString();
        } else if (period === "this_week") {
          startTime = today.toISOString();
          const weekEnd = new Date(today);
          weekEnd.setDate(weekEnd.getDate() + 6);
          weekEnd.setHours(23, 59, 59, 999);
          endTime = weekEnd.toISOString();
        } else if (period === "next_week") {
          const nextWeekStart = new Date(today);
          nextWeekStart.setDate(nextWeekStart.getDate() + 7);
          startTime = nextWeekStart.toISOString();
          const nextWeekEnd = new Date(nextWeekStart);
          nextWeekEnd.setDate(nextWeekEnd.getDate() + 6);
          nextWeekEnd.setHours(23, 59, 59, 999);
          endTime = nextWeekEnd.toISOString();
        } else if (period === "custom") {
          if (!startDate || !endDate) {
            return "Error: startDate and endDate are required when period is 'custom'";
          }
          startTime = new Date(startDate).toISOString();
          endTime = new Date(endDate).toISOString();
        } else {
          return "Error: Invalid period specified";
        }

        // Use getAppointments for detailed results with doctorId
        const appointmentsResult = await executeQuery(GET_APPOINTMENTS_QUERY, {
          clinic_id,
          doctor_id: doctorId,
          startTime,
          endTime,
        });

        const appointments = (appointmentsResult as any)?.getAppointments || [];
        const count = Array.isArray(appointments) ? appointments.length : 0;

        console.log("[get_appointment_count] getAppointments result count:", count);

        return JSON.stringify({
          period,
          count,
          channel: channelParam,
          dateRange: `${startTime} to ${endTime}`,
          appointments: appointments.slice(0, 10),
          message: `You have ${count} appointment${count !== 1 ? "s" : ""} ${period === "today" ? "today" : period === "tomorrow" ? "tomorrow" : period === "this_week" ? "this week" : period === "next_week" ? "next week" : `for the specified date range`}${channelParam !== "Offline" ? ` via ${channelParam}` : ""}`,
        });
      }

      // Use getAppointmentCount for general queries
      const result = await executeQuery(GET_APPOINTMENT_COUNT_QUERY, {
        clinic_id,
        duration,
        channel: channelParam,
      });

      const appointments = (result as any)?.getAppointmentCount || [];
      const totalCount = Array.isArray(appointments)
        ? appointments.reduce((sum: number, item: any) => sum + (item.appointmentcount || 0), 0)
        : 0;

      console.log("[get_appointment_count] getAppointmentCount raw response:", appointments);
      console.log("[get_appointment_count] Computed totalCount:", totalCount);

      return JSON.stringify({
        period,
        count: totalCount,
        channel: channelParam,
        appointments: appointments.slice(0, 10),
        message: `You have ${totalCount} appointment${totalCount !== 1 ? "s" : ""} ${period === "today" ? "today" : period === "tomorrow" ? "tomorrow" : `for ${period.replace("_", " ")}`}${channelParam !== "Offline" ? ` via ${channelParam}` : ""}`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[get_appointment_count] Appointment count query error:", errorMessage);
      if (error instanceof Error && (error as any).response) {
        console.error("[get_appointment_count] GraphQL error response:", (error as any).response);
      }
      console.error("[get_appointment_count] Stack:", error instanceof Error ? error.stack : "n/a");

      if (errorMessage && errorMessage.toLowerCase().includes("couldn't find data")) {
        return JSON.stringify({
          period,
          count: 0,
          channel: channel || "Offline",
          message: "The system reported no appointment data for the requested period.",
        });
      }

      return `Error fetching appointment count: ${errorMessage}. Please verify your GraphQL endpoint, authentication token, clinic_id, and cookie configuration.`;
    }
  },
});

