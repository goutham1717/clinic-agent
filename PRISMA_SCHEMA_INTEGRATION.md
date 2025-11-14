# Prisma Schema Integration Complete ✅

## What Was Updated

I've successfully integrated your Prisma schema into the SQL-based agent. Here's what was changed:

### 1. **Database Connection** (`src/services/database.ts`)
   - ✅ Added `DATABASE_URL` parsing support
   - ✅ Automatically extracts connection details from: `postgresql://user:password@host:port/database?schema=public`
   - ✅ Falls back to individual `DB_*` environment variables if `DATABASE_URL` is not provided

### 2. **SQL Queries Updated** (`src/tools/appointments-sql.ts`)
   - ✅ Table names: `"AppointmentDetails"` and `"PatientProfile"` (matching Prisma model names)
   - ✅ Column names: Using exact Prisma field names with quoted identifiers
     - `"aid"` (primary key)
     - `"clinic_id"`, `"doctor_id"`, `"patientProfileId"` (camelCase as in Prisma)
     - `"start_time"`, `"end_time"`, `"channel"`, `"status"`, `"service_type"`
   - ✅ Status filtering: Excludes cancelled appointments (`CN`, `CND`, `CMNP`)
   - ✅ Channel enum: `Offline`, `Online` (matching your Prisma enum)

### 3. **Schema Mapping**

| Prisma Model | Database Table | Key Fields |
|-------------|----------------|------------|
| `AppointmentDetails` | `"AppointmentDetails"` | `aid`, `clinic_id`, `doctor_id`, `patientProfileId`, `start_time`, `end_time`, `channel`, `status` |
| `PatientProfile` | `"PatientProfile"` | `id`, `first_name`, `last_name`, `mobile` |

**AppointmentStatus Enum Values:**
- Active: `BK`, `CK`, `OG`, `CM`, `AP`
- Cancelled: `CN`, `CND`, `CMNP`

**Channel Enum Values:**
- `Offline`
- `Online`

## Environment Setup

Add this to your `.env` file:

```env
DATABASE_URL="postgresql://validator_user:validator_password@localhost:5432/medtrack?schema=public"
```

Or use individual variables:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=medtrack
DB_USER=validator_user
DB_PASSWORD=validator_password
DB_SSL=false
```

## Testing

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start the server**:
   ```bash
   npm run dev
   ```

3. **Test the agent**:
   ```bash
   curl -X POST http://localhost:3003/clinic-agent/api/agent \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer YOUR_JWT_TOKEN" \
     -d '{"message": "How many appointments do I have today?"}'
   ```

## SQL Query Example

The agent now executes queries like this:

```sql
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
  AND a."status" NOT IN ('CN', 'CND', 'CMNP')
ORDER BY a."start_time" ASC
LIMIT 100;
```

## Notes

- **Quoted Identifiers**: All table and column names are quoted (`"AppointmentDetails"`) to handle PostgreSQL case sensitivity
- **Prisma Convention**: Using Prisma's exact model and field names (camelCase for relations like `patientProfileId`)
- **Status Values**: The cancelled statuses are `CN`, `CND`, and `CMNP` (not `CNMP` as initially assumed)

## Next Steps

The agent is now ready to query your database! You can:

1. Test appointment queries
2. Add more tools for other operations (patient info, prescriptions, etc.)
3. Extend the SQL queries for more complex operations

If you encounter any issues with table/column names, it might be because Prisma uses a different naming convention. In that case, we can adjust the queries to match your actual database schema.

