import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";
import { config } from "dotenv";
import { executeQuery, getClinicId } from "../services/database";
import { getCurrentAuthContext } from "../services/graphql";

config();

/**
 * SQL-based revenue query tool
 * 
 * Queries revenue from PaymentDetails table based on appointments
 * Revenue = sum of payment amounts (minus discounts) for paid appointments
 */

export const getRevenueTool = new DynamicStructuredTool({
  name: "get_revenue",
  description: `CRITICAL: Use this tool whenever the user asks about revenue, income, earnings, payments, or financial information.

  ALWAYS use this tool when the user asks questions like:
  - "What's my revenue this month/week/year?"
  - "How much did I earn today/this month?"
  - "What's my total income?"
  - "Show me payment statistics"
  - "How much revenue did I get?"
  - Any question about money, payments, or financial data

  This tool queries the clinic's database directly using SQL to get real-time revenue data from payment records. You MUST use this tool - never guess or make up revenue numbers.

  Parameters:
  - period: REQUIRED. One of: "today", "yesterday", "this_week", "this_month", "this_year", "last_month", "last_year", or "custom"
  - clinicId: Optional. Defaults to CLINIC_ID from environment. The clinic identifier.
  - startDate/endDate: Required only if period is "custom"
  - paymentStatus: Optional. Filter by payment status (e.g., "paid", "completed"). Defaults to all paid/completed payments`,
  schema: z.object({
    period: z.enum(["today", "yesterday", "this_week", "this_month", "this_year", "last_month", "last_year", "custom"]).describe(
      "Time period: 'today', 'yesterday', 'this_week', 'this_month', 'this_year', 'last_month', 'last_year', or 'custom'"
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
    paymentStatus: z.string().optional().describe(
      "Optional: Filter by payment status (e.g., 'paid', 'completed', 'success'). If not provided, includes all payments with positive amounts"
    ),
  }),
  func: async ({ period, startDate, endDate, clinicId, paymentStatus }) => {
    console.log("[get_revenue] Invoked with args:", {
      period,
      startDate,
      endDate,
      clinicId,
      paymentStatus,
    });

    try {
      const authContext = getCurrentAuthContext();
      const authHeader = authContext?.authorization || (process.env.GRAPHQL_TOKEN ? `Bearer ${process.env.GRAPHQL_TOKEN}` : undefined);
      const bearerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice("Bearer ".length) : undefined;
      
      const resolvedClinicId = getClinicId(clinicId, bearerToken);
      console.log("[get_revenue] Resolved clinic_id:", resolvedClinicId);

      if (!resolvedClinicId) {
        return "Error: Unable to determine clinic_id. Please provide clinicId in the tool input, set CLINIC_ID in the environment, or ensure a valid JWT with clinicIds is provided.";
      }

      // Calculate date range based on period
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let startTime: Date;
      let endTime: Date;

      if (period === "today") {
        startTime = new Date(today);
        endTime = new Date(today);
        endTime.setHours(23, 59, 59, 999);
      } else if (period === "yesterday") {
        startTime = new Date(today);
        startTime.setDate(startTime.getDate() - 1);
        endTime = new Date(startTime);
        endTime.setHours(23, 59, 59, 999);
      } else if (period === "this_week") {
        // Start of week (Monday)
        const dayOfWeek = today.getDay();
        const diff = today.getDate() - dayOfWeek + (dayOfWeek === 0 ? -6 : 1); // Adjust to Monday
        startTime = new Date(today.setDate(diff));
        startTime.setHours(0, 0, 0, 0);
        endTime = new Date(now);
      } else if (period === "this_month") {
        startTime = new Date(today.getFullYear(), today.getMonth(), 1);
        startTime.setHours(0, 0, 0, 0);
        endTime = new Date(now);
      } else if (period === "this_year") {
        startTime = new Date(today.getFullYear(), 0, 1);
        startTime.setHours(0, 0, 0, 0);
        endTime = new Date(now);
      } else if (period === "last_month") {
        startTime = new Date(today.getFullYear(), today.getMonth() - 1, 1);
        startTime.setHours(0, 0, 0, 0);
        endTime = new Date(today.getFullYear(), today.getMonth(), 0);
        endTime.setHours(23, 59, 59, 999);
      } else if (period === "last_year") {
        startTime = new Date(today.getFullYear() - 1, 0, 1);
        startTime.setHours(0, 0, 0, 0);
        endTime = new Date(today.getFullYear() - 1, 11, 31);
        endTime.setHours(23, 59, 59, 999);
      } else if (period === "custom") {
        if (!startDate || !endDate) {
          return "Error: startDate and endDate are required when period is 'custom'";
        }
        startTime = new Date(startDate);
        endTime = new Date(endDate);
      } else {
        return "Error: Invalid period specified";
      }

      // Build SQL query to get revenue from PaymentDetails
      // PaymentDetails is linked to AppointmentDetails via paymentDetailsPid
      // Revenue = sum of (amount - discount) for paid appointments
      // Note: AppointmentDetails.paymentDetailsPid -> PaymentDetails.pid
      let query = `
        SELECT 
          COALESCE(SUM(pd."amount" - COALESCE(pd."discount", 0)), 0) as total_revenue,
          COUNT(DISTINCT pd."pid") as payment_count,
          COUNT(DISTINCT ad."aid") as appointment_count,
          COALESCE(SUM(COALESCE(pd."discount", 0)), 0) as total_discounts,
          COALESCE(SUM(pd."amount"), 0) as total_amount
        FROM "PaymentDetails" pd
        INNER JOIN "AppointmentDetails" ad ON pd."pid" = ad."paymentDetailsPid"
        WHERE ad."clinic_id" = $1
          AND pd."created_at" >= $2
          AND pd."created_at" <= $3
      `;

      const params: any[] = [resolvedClinicId, startTime.toISOString(), endTime.toISOString()];

      // Add payment status filter if provided
      if (paymentStatus) {
        query += ` AND pd."payment_status" = $${params.length + 1}`;
        params.push(paymentStatus);
      } else {
        // Default: only include payments with positive amounts and successful status
        // Common successful statuses: 'paid', 'completed', 'success', 'PAID', 'COMPLETED'
        query += ` AND pd."amount" > 0 
          AND (pd."payment_status" IS NULL 
            OR LOWER(pd."payment_status") IN ('paid', 'completed', 'success', 'done', 'settled')
            OR pd."payment_status" = '')`;
      }

      console.log("[get_revenue] SQL Query:", query);
      console.log("[get_revenue] Parameters:", params);

      const result = await executeQuery(query, params);
      const row = result.rows[0];

      const totalRevenue = parseFloat(row?.total_revenue || "0");
      const paymentCount = parseInt(row?.payment_count || "0", 10);
      const appointmentCount = parseInt(row?.appointment_count || "0", 10);
      const totalDiscounts = parseFloat(row?.total_discounts || "0");
      const totalAmount = parseFloat(row?.total_amount || "0");

      const periodLabel = 
        period === "today" ? "today" :
        period === "yesterday" ? "yesterday" :
        period === "this_week" ? "this week" :
        period === "this_month" ? "this month" :
        period === "this_year" ? "this year" :
        period === "last_month" ? "last month" :
        period === "last_year" ? "last year" :
        `from ${startDate} to ${endDate}`;

      return JSON.stringify({
        period,
        periodLabel,
        revenue: totalRevenue,
        totalAmount,
        totalDiscounts,
        paymentCount,
        appointmentCount,
        currency: "INR", // Adjust based on your currency
        message: `Your revenue ${periodLabel} is ₹${totalRevenue.toFixed(2)}. This includes ${paymentCount} payment${paymentCount !== 1 ? "s" : ""} from ${appointmentCount} appointment${appointmentCount !== 1 ? "s" : ""}. Total discounts applied: ₹${totalDiscounts.toFixed(2)}.`,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : "Unknown error";
      console.error("[get_revenue] SQL query error:", errorMessage);
      console.error("[get_revenue] Stack:", error instanceof Error ? error.stack : "n/a");

      // Return 0 if no data found or table doesn't exist
      if (errorMessage.toLowerCase().includes("does not exist") || 
          errorMessage.toLowerCase().includes("relation") ||
          errorMessage.toLowerCase().includes("table")) {
        return JSON.stringify({
          period,
          revenue: 0,
          message: `Database table or column not found. Please verify the PaymentDetails table exists. Error: ${errorMessage}`,
        });
      }

      return `Error fetching revenue: ${errorMessage}. Please verify your database connection and schema configuration.`;
    }
  },
});

