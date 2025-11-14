import { Pool, QueryResult } from 'pg';
import { config } from 'dotenv';
import { Buffer } from 'buffer';

config();

/**
 * Parse DATABASE_URL if provided, otherwise use individual environment variables
 * Format: postgresql://user:password@host:port/database?schema=public
 */
function parseDatabaseUrl(): {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
} {
  const databaseUrl = process.env.DATABASE_URL;
  
  if (databaseUrl) {
    try {
      // Parse postgresql://user:password@host:port/database?schema=public
      const url = new URL(databaseUrl);
      const auth = url.username && url.password 
        ? { user: decodeURIComponent(url.username), password: decodeURIComponent(url.password) }
        : { user: '', password: '' };
      
      return {
        host: url.hostname,
        port: parseInt(url.port || '5432', 10),
        database: url.pathname.replace(/^\//, '').split('?')[0], // Remove leading / and query params
        user: auth.user,
        password: auth.password,
      };
    } catch (error) {
      console.warn('[Database] Failed to parse DATABASE_URL, falling back to individual env vars:', error);
    }
  }
  
  // Fallback to individual environment variables
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    database: process.env.DB_NAME || '',
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
  };
}

const dbConfig = parseDatabaseUrl();
const DB_SSL = process.env.DB_SSL === 'true' || process.env.DB_SSL === '1';

// Create a connection pool for better performance
let pool: Pool | null = null;

/**
 * Initialize database connection pool
 */
export function initializeDatabase(): Pool {
  if (pool) {
    return pool;
  }

  if (!dbConfig.database || !dbConfig.user || !dbConfig.password) {
    throw new Error(
      'Database configuration missing. Please set DATABASE_URL or individual DB_* environment variables.'
    );
  }

  pool = new Pool({
    host: dbConfig.host,
    port: dbConfig.port,
    database: dbConfig.database,
    user: dbConfig.user,
    password: dbConfig.password,
    ssl: DB_SSL ? { rejectUnauthorized: false } : false,
    max: 20, // Maximum number of clients in the pool
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 2000,
  });

  // Handle pool errors
  pool.on('error', (err) => {
    console.error('Unexpected database pool error:', err);
  });

  console.log('[Database] Connection pool initialized');
  console.log('[Database] Host:', dbConfig.host);
  console.log('[Database] Port:', dbConfig.port);
  console.log('[Database] Database:', dbConfig.database);
  console.log('[Database] User:', dbConfig.user);
  console.log('[Database] SSL:', DB_SSL);

  return pool;
}

/**
 * Get database connection pool (initializes if needed)
 */
export function getPool(): Pool {
  if (!pool) {
    return initializeDatabase();
  }
  return pool;
}

/**
 * Execute a SQL query
 * @param query SQL query string
 * @param params Query parameters (for parameterized queries)
 * @returns Query result
 */
export async function executeQuery<T = any>(
  query: string,
  params?: any[]
): Promise<QueryResult<T>> {
  const dbPool = getPool();
  
  try {
    console.log('[Database] Executing query:', query.substring(0, 100) + (query.length > 100 ? '...' : ''));
    if (params) {
      console.log('[Database] Query parameters:', params);
    }
    
    const result = await dbPool.query<T>(query, params);
    console.log('[Database] Query returned', result.rowCount, 'rows');
    
    return result;
  } catch (error) {
    console.error('[Database] Query error:', error);
    throw error;
  }
}

/**
 * Get clinic ID from JWT token or environment
 * Similar to the GraphQL version but for SQL context
 */
export function getClinicId(clinicId?: string, authToken?: string): string {
  // Priority 1: Explicitly provided clinicId
  if (clinicId && clinicId.trim()) {
    console.log("[getClinicId] Using provided clinicId:", clinicId);
    return clinicId.trim();
  }

  // Priority 2: Environment variable
  const envClinicId = process.env.CLINIC_ID;
  if (envClinicId && envClinicId.trim()) {
    console.log("[getClinicId] Using CLINIC_ID from environment:", envClinicId);
    return envClinicId.trim();
  }

  // Priority 3: Extract from JWT token
  const token = authToken?.trim() || process.env.GRAPHQL_TOKEN;
  if (!token) {
    console.warn("[getClinicId] No token available for clinic ID extraction");
    return "";
  }

  console.log("[getClinicId] Attempting to extract clinicId from JWT token");
  console.log("[getClinicId] Token present:", Boolean(token));
  console.log("[getClinicId] Token source:", authToken ? "request header" : "environment variable");

  try {
    const [, payloadPart] = token.split(".");
    if (!payloadPart) {
      console.warn("[getClinicId] Invalid token format: missing payload");
      return "";
    }

    // Support base64url encoding
    const normalizedPayload = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload =
      normalizedPayload + "=".repeat((4 - (normalizedPayload.length % 4)) % 4);
    const decoded = Buffer.from(paddedPayload, "base64").toString("utf8");
    const payload = JSON.parse(decoded);

    console.log("[getClinicId] Decoded JWT payload keys:", Object.keys(payload));
    console.log("[getClinicId] JWT payload clinicIds:", payload?.clinicIds);
    console.log("[getClinicId] JWT payload clinicId:", payload?.clinicId);

    if (payload?.clinicIds && Array.isArray(payload.clinicIds) && payload.clinicIds.length > 0) {
      const totalClinicIds = payload.clinicIds.length;
      const extractedClinicId = payload.clinicIds[0]; // Always select the first clinic ID
      
      if (totalClinicIds > 1) {
        console.log(`[getClinicId] Found ${totalClinicIds} clinic IDs in token:`, payload.clinicIds);
        console.log(`[getClinicId] Selecting the first clinic ID: ${extractedClinicId}`);
      }
      
      console.log("[getClinicId] ✅ Successfully extracted clinicId from JWT (clinicIds array):", extractedClinicId);
      return extractedClinicId;
    }

    if (payload?.clinicId && typeof payload.clinicId === "string") {
      console.log("[getClinicId] ✅ Successfully extracted clinicId from JWT (clinicId field):", payload.clinicId);
      return payload.clinicId;
    }

    console.warn("[getClinicId] JWT token does not contain clinicIds or clinicId field");
  } catch (error) {
    console.error("[getClinicId] ❌ Failed to decode clinic ID from token:", error);
    if (error instanceof Error) {
      console.error("[getClinicId] Error details:", error.message);
    }
  }

  return "";
}

/**
 * Get doctor ID from JWT token or environment
 */
export function getDoctorId(authToken?: string): string {
  // Priority 1: Environment variable
  const envDoctorId = process.env.DOCTOR_ID;
  if (envDoctorId && envDoctorId.trim()) {
    console.log("[getDoctorId] Using DOCTOR_ID from environment:", envDoctorId);
    return envDoctorId.trim();
  }

  // Priority 2: Extract from JWT token
  const token = authToken?.trim() || process.env.GRAPHQL_TOKEN;
  if (!token) {
    console.warn("[getDoctorId] No token available for doctor ID extraction");
    return "";
  }

  console.log("[getDoctorId] Attempting to extract doctorId from JWT token");

  try {
    const [, payloadPart] = token.split(".");
    if (!payloadPart) {
      console.warn("[getDoctorId] Invalid token format: missing payload");
      return "";
    }

    // Support base64url encoding
    const normalizedPayload = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload =
      normalizedPayload + "=".repeat((4 - (normalizedPayload.length % 4)) % 4);
    const decoded = Buffer.from(paddedPayload, "base64").toString("utf8");
    const payload = JSON.parse(decoded);

    console.log("[getDoctorId] Decoded JWT payload keys:", Object.keys(payload));
    console.log("[getDoctorId] JWT payload sub (user ID):", payload?.sub);
    console.log("[getDoctorId] JWT payload doctorId:", payload?.doctorId);
    console.log("[getDoctorId] JWT payload doctor_id:", payload?.doctor_id);

    // Check for doctorId or doctor_id field
    if (payload?.doctorId && typeof payload.doctorId === "string") {
      console.log("[getDoctorId] ✅ Successfully extracted doctorId from JWT (doctorId field):", payload.doctorId);
      return payload.doctorId;
    }

    if (payload?.doctor_id && typeof payload.doctor_id === "string") {
      console.log("[getDoctorId] ✅ Successfully extracted doctorId from JWT (doctor_id field):", payload.doctor_id);
      return payload.doctor_id;
    }

    // Fallback: use 'sub' as doctor ID if role is DOCTOR
    if (payload?.role === "DOCTOR" && payload?.sub && typeof payload.sub === "string") {
      console.log("[getDoctorId] ✅ Using 'sub' as doctorId (role is DOCTOR):", payload.sub);
      return payload.sub;
    }

    console.warn("[getDoctorId] JWT token does not contain doctorId, doctor_id, or valid sub for DOCTOR role");
  } catch (error) {
    console.error("[getDoctorId] ❌ Failed to decode doctor ID from token:", error);
    if (error instanceof Error) {
      console.error("[getDoctorId] Error details:", error.message);
    }
  }

  return "";
}

/**
 * Test database connection
 */
export async function testConnection(): Promise<boolean> {
  try {
    const result = await executeQuery('SELECT NOW() as current_time');
    console.log('[Database] Connection test successful:', result.rows[0]);
    return true;
  } catch (error) {
    console.error('[Database] Connection test failed:', error);
    return false;
  }
}

/**
 * Close database connection pool
 */
export async function closeDatabase(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
    console.log('[Database] Connection pool closed');
  }
}

