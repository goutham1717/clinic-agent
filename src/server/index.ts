import express from "express";
import cors from "cors";
import { appConfig } from "../config";
import { healthCheck, agentHandler } from "./routes";
import { initializeDatabase, testConnection } from "../services/database";

/**
 * Create and configure the Express server
 */
export function createServer() {
  const server = express();
  
  // Middleware
  server.use(cors());
  server.use(express.json());
  
  // Routes
  server.get("/clinic-agent/api/health", healthCheck);
  server.post("/clinic-agent/api/agent", agentHandler);
  
  return server;
}

/**
 * Start the server
 */
export async function startServer() {
  // Initialize database connection
  try {
    initializeDatabase();
    const connected = await testConnection();
    if (!connected) {
      console.warn("⚠️  Database connection test failed, but continuing...");
    }
  } catch (error) {
    console.error("❌ Failed to initialize database:", error);
    console.warn("⚠️  Server will start, but database operations may fail");
  }
  
  const server = createServer();
  
  server.listen(appConfig.port, () => {
    console.log("🏥 Clinic Assistant API ready");
    console.log(`Listening on http://localhost:${appConfig.port}`);
    console.log(`Model: ${appConfig.anthropicModel}`);
  });
  
  return server;
}

