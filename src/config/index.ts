import { config } from "dotenv";

config();

/**
 * Application configuration
 */
export const appConfig = {
  port: parseInt(process.env.PORT ?? "3003", 10),
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModel: process.env.ANTHROPIC_LLM_MODEL || "claude-3-5-haiku-20241022",
  langsmithApiKey: process.env.LANGCHAIN_API_KEY,
  langsmithProject: process.env.LANGCHAIN_PROJECT || "clinic-assistant",
};

