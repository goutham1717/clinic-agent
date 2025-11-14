/**
 * Clinic Management AI Assistant
 * 
 * Main entry point for the clinic assistant application.
 * This assistant helps doctors manage clinic operations through natural language queries.
 */

import { startServer } from "./server";

// Start the server
startServer().catch((error) => {
  console.error("Failed to start server:", error);
  process.exit(1);
});
