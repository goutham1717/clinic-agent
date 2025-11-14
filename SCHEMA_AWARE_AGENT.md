# Schema-Aware Intelligent Agent ✅

## Overview

I've enhanced the agent with **schema-aware intelligence** that allows it to:
1. Query comprehensive patient information including medications, symptoms, diagnosis, and lab results
2. **Generate SQL queries dynamically** based on the database schema and natural language requests

## New Tools Added

### 1. **Patient Information Tool** (`get_patient_info`)
Retrieves comprehensive patient data including:
- **Basic Profile**: Name, contact, demographics, address
- **Appointment History**: Past appointments with payment details
- **Prescriptions**: Complete prescription details including:
  - Symptoms
  - Diagnosis
  - Medications (with dosage, frequency, duration, timing)
  - Lab Tests
  - Lab Vitals
  - Vitals
  - Medical Advices

**Usage Examples:**
- "Show me patient info for John Doe"
- "What are the symptoms for patient 1234567890?"
- "What medications is [patient name] taking?"
- "Show me prescription history for [patient]"

### 2. **Schema-Aware SQL Query Tool** (`execute_schema_query`) 🧠
**This is the intelligent part!** The agent can now:
- Read and understand the database schema
- Generate SQL queries dynamically based on natural language
- Join multiple tables correctly
- Query complex relationships (symptoms, diagnosis, medications, etc.)

**How It Works:**
1. The agent has the full database schema embedded in its system prompt
2. When a user asks for data not covered by standard tools, the agent:
   - Analyzes the request
   - Reviews the schema to understand table relationships
   - Generates a proper SQL SELECT query
   - Executes it safely (read-only, with validation)

**Safety Features:**
- ✅ Only allows SELECT queries (read-only)
- ✅ Blocks dangerous operations (INSERT, UPDATE, DELETE, DROP, etc.)
- ✅ Validates query syntax
- ✅ Limits results to 100 rows
- ✅ Uses parameterized queries to prevent SQL injection

**Usage Examples:**
- "Show me all patients with diabetes diagnosis"
- "List all appointments with payment amount > 1000"
- "Find patients who had lab tests in the last month"
- "Get all prescriptions with specific medication name"

## Database Schema Context

The agent now has full knowledge of:
- **13 main tables**: AppointmentDetails, PatientProfile, PaymentDetails, Prescription, Rx_Entities, Symptoms, Diagnosis, PrescriptionMedication, LabTest, LabVitals, Vitals, Medication, Schedule
- **Relationships**: How tables connect (foreign keys, joins)
- **Column names**: Exact field names with proper casing
- **Data types**: Understanding of DateTime, JSON, enums, etc.

## Example: How the Agent Uses Schema Intelligence

**User Query:** "Show me all patients who have been prescribed 'Paracetamol' in the last 3 months"

**Agent's Process:**
1. Recognizes this needs a custom query (not covered by standard tools)
2. Reviews schema:
   - `PrescriptionMedication` has `name` field
   - `Prescription` links to `PrescriptionMedication` via `Rx_Entities`
   - `Prescription` has `created_at` for date filtering
   - `Prescription` links to `PatientProfile` via `patientProfileId`
3. Generates SQL:
   ```sql
   SELECT DISTINCT
     pp."first_name",
     pp."last_name",
     pp."mobile",
     pm."name" as medication_name,
     p."created_at"
   FROM "PrescriptionMedication" pm
   INNER JOIN "Rx_Entities" re ON pm."rx_EntitiesId" = re."id"
   INNER JOIN "Prescription" p ON re."id" = p."rx_EntitiesId"
   INNER JOIN "PatientProfile" pp ON p."patientProfileId" = pp."id"
   WHERE LOWER(pm."name") LIKE '%paracetamol%'
     AND p."created_at" >= NOW() - INTERVAL '3 months'
     AND p."clinicId" = $1
   ORDER BY p."created_at" DESC
   ```
4. Executes query and presents results

## Files Created/Modified

### New Files:
- `src/tools/patient-info.ts` - Patient information retrieval tool
- `src/tools/schema-query.ts` - Schema-aware SQL query builder tool

### Modified Files:
- `src/tools/index.ts` - Added new tools to the collection
- `src/config/model.ts` - Updated system prompt with schema context and tool instructions

## Testing the Intelligence

### Test Patient Info:
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"message": "Show me patient information for [patient name or mobile]"}'
```

### Test Schema-Aware Query:
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{"message": "Show me all patients diagnosed with diabetes"}'
```

The agent will:
1. Understand the request
2. Review the schema
3. Generate appropriate SQL
4. Execute and return results

## Key Features

✅ **Comprehensive Patient Data**: Get all patient information in one query
✅ **Schema Intelligence**: Agent understands database structure
✅ **Dynamic SQL Generation**: Creates queries based on natural language
✅ **Safe Execution**: Read-only queries with validation
✅ **Complex Joins**: Handles multi-table relationships correctly
✅ **JSON Field Support**: Can query JSON fields in the schema

## Limitations & Future Enhancements

Current limitations:
- SQL generation is based on LLM understanding (may need refinement)
- No query optimization (relies on database)
- Limited to SELECT queries (by design for safety)

Potential enhancements:
- Query result caching
- Query performance monitoring
- More sophisticated query validation
- Support for aggregations and analytics

## Conclusion

The agent is now **intelligent enough** to:
- ✅ Read and understand the database schema
- ✅ Generate SQL queries based on natural language
- ✅ Retrieve comprehensive patient data including medications, symptoms, diagnosis
- ✅ Handle complex multi-table queries
- ✅ Do all of this safely with proper validation

The agent can now answer questions like:
- "What patients have been prescribed [medication]?"
- "Show me all appointments with symptoms of [condition]"
- "List patients with lab test results above [value]"
- And many more complex queries!

All while maintaining safety and data privacy standards.

