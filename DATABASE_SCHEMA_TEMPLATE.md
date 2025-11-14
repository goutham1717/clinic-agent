# Database Schema Template

Please provide your database schema information so we can update the SQL queries to match your actual table structure.

## Required Information

### 1. Database Connection Details
Add these to your `.env` file:
```env
DB_HOST=localhost
DB_PORT=5432
DB_NAME=your_database_name
DB_USER=your_database_user
DB_PASSWORD=your_database_password
DB_SSL=false  # Set to true if using SSL
```

### 2. Appointment Table Schema

Please provide:
- **Table name**: (e.g., `appointments`, `appointment`, `appointment_details`)
- **Column names and types**:
  - Primary key column (e.g., `id`, `aid`, `appointment_id`)
  - `clinic_id` column name and type
  - `doctor_id` column name and type
  - `patient_profile_id` or patient reference column
  - `start_time` column name and type (timestamp/datetime)
  - `end_time` column name and type (timestamp/datetime)
  - `channel` column name and type (e.g., 'ONLINE', 'WALKIN', 'PHONE', 'Offline')
  - `status` column name and type (e.g., 'AP', 'BK', 'CK', 'CM', 'CN', etc.)
  - `service_type` column name and type
  - Any other relevant columns

### 3. Patient Profile Table Schema

Please provide:
- **Table name**: (e.g., `patient_profiles`, `patients`, `patient`)
- **Column names**:
  - Primary key column
  - `first_name`
  - `last_name`
  - `mobile`
  - Any other relevant columns

### 4. Example SQL Query

Please provide an example of how you would query appointments, for example:
```sql
SELECT 
  a.id as aid,
  a.start_time,
  a.end_time,
  a.channel,
  a.status,
  a.service_type,
  pp.first_name,
  pp.last_name,
  pp.mobile
FROM appointments a
LEFT JOIN patient_profiles pp ON a.patient_profile_id = pp.id
WHERE a.clinic_id = 'some-clinic-id'
  AND a.start_time >= '2024-01-01'
  AND a.start_time <= '2024-01-31'
  AND a.status NOT IN ('CN', 'CND', 'CNMP')
ORDER BY a.start_time ASC;
```

### 5. Status Values

Please list all possible status values and which ones should be excluded from counts (cancelled appointments):
- Active statuses: (e.g., 'AP', 'BK', 'CK', 'CM', 'OG')
- Cancelled statuses: (e.g., 'CN', 'CND', 'CNMP')

## Current Implementation

The current SQL queries in `src/tools/appointments-sql.ts` assume:
- Table: `appointments`
- Patient join: `patient_profiles` on `patient_profile_id`
- Columns: `clinic_id`, `doctor_id`, `start_time`, `end_time`, `channel`, `status`, `service_type`
- Cancelled statuses: `'CN', 'CND', 'CNMP'`

**These will need to be updated based on your actual schema.**

## Next Steps

1. Provide the schema information above
2. We'll update `src/tools/appointments-sql.ts` with the correct table and column names
3. Test the connection and queries
4. Add more tools as needed (patient info, lab results, etc.)

