import { DynamicStructuredTool } from "@langchain/core/tools";
import { getAppointmentCountToolSQL } from "./appointments-sql";
import { getRevenueTool } from "./revenue";
import { getPatientInfoTool } from "./patient-info";
import { schemaQueryTool, SCHEMA_CONTEXT_FOR_LLM } from "./schema-query";
import { createAppointmentTool, updateAppointmentTool, deleteAppointmentTool } from "./appointment-mutations";

/**
 * Collection of all available tools for the clinic assistant
 * Add new tools here as they are created
 */
export const clinicTools: DynamicStructuredTool[] = [
  // Appointment management (SQL-based)
  getAppointmentCountToolSQL,
  
  // Appointment mutations (create, update, delete)
  createAppointmentTool,
  updateAppointmentTool,
  deleteAppointmentTool,
  
  // Revenue and financial queries (SQL-based)
  getRevenueTool,
  
  // Patient information and medical data (SQL-based)
  getPatientInfoTool,
  
  // Advanced: Schema-aware SQL query builder
  schemaQueryTool,
];

/**
 * Export individual tools for direct use if needed
 */
export { getAppointmentCountToolSQL } from "./appointments-sql";
export { getRevenueTool } from "./revenue";
export { getPatientInfoTool } from "./patient-info";
export { schemaQueryTool, SCHEMA_CONTEXT_FOR_LLM } from "./schema-query";
export { createAppointmentTool, updateAppointmentTool, deleteAppointmentTool } from "./appointment-mutations";

