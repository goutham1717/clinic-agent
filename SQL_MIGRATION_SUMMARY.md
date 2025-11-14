# SQL Migration Summary

## ✅ What's Been Done

I've successfully migrated the agent from GraphQL to direct SQL queries. Here's what was implemented:

### 1. **Database Service** (`src/services/database.ts`)
   - PostgreSQL connection pool using `pg` library
   - Connection management with environment variables
   - Query execution with parameterized queries (SQL injection protection)
   - JWT token decoding for clinic ID extraction

### 2. **SQL-Based Appointment Tool** (`src/tools/appointments-sql.ts`)
   - Replaced GraphQL queries with direct SQL queries
   - Supports all the same functionality:
     - Today, tomorrow, this week, next week, custom date ranges
     - Channel filtering (ONLINE, WALKIN, PHONE, etc.)
     - Doctor ID filtering
     - Status filtering (excludes cancelled appointments)

### 3. **Updated Dependencies**
   - Added `pg` (PostgreSQL client) to `package.json`
   - Added `@types/pg` for TypeScript support

### 4. **Server Initialization**
   - Database connection is initialized when server starts
   - Connection test runs on startup
   - Graceful error handling if database is unavailable

## 📋 What You Need to Provide

### 1. **Database Connection Details**

Add these to your `.env` file:

```env
# Database Configuration
DB_HOST=localhost          # or your database host
DB_PORT=5432               # PostgreSQL default port
DB_NAME=your_database_name
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_SSL=false               # Set to true if using SSL connection
```

### 2. **Database Schema Information**

Please provide:

1. **Appointment table name**: (e.g., `appointments`, `appointment`, `appointment_details`)

2. **Appointment table columns**:
   - Primary key column name (e.g., `id`, `aid`, `appointment_id`)
   - `clinic_id` column name and type
   - `doctor_id` column name and type  
   - `patient_profile_id` or patient reference column name
   - `start_time` column name and type
   - `end_time` column name and type
   - `channel` column name and possible values
   - `status` column name and possible values
   - `service_type` column name (if exists)

3. **Patient profile table name**: (e.g., `patient_profiles`, `patients`, `patient`)

4. **Patient profile table columns**:
   - Primary key column name
   - `first_name` column name
   - `last_name` column name
   - `mobile` column name

5. **Status values**:
   - Which statuses represent cancelled appointments? (currently assumes: `'CN', 'CND', 'CNMP'`)
   - What are the active statuses?

6. **Example SQL query** that you would use to fetch appointments (so we can match your exact schema)

## 🔧 Current Assumptions

The current SQL queries assume:
- Table: `appointments`
- Patient join table: `patient_profiles` 
- Join condition: `a.patient_profile_id = pp.id`
- Columns: `id`, `clinic_id`, `doctor_id`, `start_time`, `end_time`, `channel`, `status`, `service_type`
- Cancelled statuses: `'CN', 'CND', 'CNMP'`

**These will need to be updated once you provide your actual schema.**

## 🚀 Next Steps

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Add database credentials** to `.env` file

3. **Provide your database schema** (see `DATABASE_SCHEMA_TEMPLATE.md` for details)

4. **Update SQL queries** in `src/tools/appointments-sql.ts` with your actual table/column names

5. **Test the connection**:
   ```bash
   npm run dev
   ```

6. **Test the agent** with a query like:
   ```bash
   curl -X POST http://localhost:3003/clinic-agent/api/agent \
     -H "Content-Type: application/json" \
     -H "Authorization: Bearer YOUR_TOKEN" \
     -d '{"message": "How many appointments do I have today?"}'
   ```

## 📝 Files Modified

- `package.json` - Added `pg` and `@types/pg`
- `src/services/database.ts` - New database service
- `src/tools/appointments-sql.ts` - New SQL-based appointment tool
- `src/tools/index.ts` - Updated to use SQL tool
- `src/server/index.ts` - Added database initialization
- `src/index.ts` - Updated to handle async server start

## 📝 Files Created

- `src/services/database.ts` - Database connection and query service
- `src/tools/appointments-sql.ts` - SQL-based appointment queries
- `DATABASE_SCHEMA_TEMPLATE.md` - Template for schema information
- `SQL_MIGRATION_SUMMARY.md` - This file

## 🔄 GraphQL Files (Still Available)

The GraphQL files are still in the codebase but not being used:
- `src/services/graphql.ts` - Can be removed if not needed
- `src/tools/appointments.ts` - Can be removed if not needed

You can remove these once SQL is working and confirmed.

## 💡 Benefits of SQL Approach

1. **Direct database access** - No GraphQL layer overhead
2. **More flexible queries** - Can write complex SQL as needed
3. **Better performance** - Direct queries are typically faster
4. **Easier debugging** - SQL queries are easier to test and debug
5. **Full control** - Can optimize queries for your specific use case

