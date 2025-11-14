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

  // CORS configuration
  const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:3000',
    'http://localhost:5174',
    process.env.FRONTEND_URL,
  ].filter(Boolean) as string[];

  server.use(cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (like mobile apps, Postman, etc.)
      if (!origin) {
        return callback(null, true);
      }
      
      // Check if origin is in allowed list
      if (allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        // In development, allow all origins
        if (process.env.NODE_ENV !== 'production') {
          callback(null, true);
        } else {
          callback(new Error('Not allowed by CORS'));
        }
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Cookie'],
    exposedHeaders: ['Content-Type'],
  }));
  
  // Middleware
  // server.use(cors());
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

