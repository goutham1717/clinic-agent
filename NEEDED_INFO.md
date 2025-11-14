# Information Needed for Clinic Assistant Implementation

## ✅ Already Implemented
- GraphQL client service
- System prompt with clinic context
- Appointment count tool (template - needs your schema details)
- Basic infrastructure

## 📋 Information Needed from You

### 1. GraphQL Schema Details

Please provide the **exact GraphQL queries/mutations** for:

#### Appointments
- [ ] Query name for getting appointment count (e.g., `appointmentCount`, `appointments`, `getAppointments`)
- [ ] Query parameters (e.g., `date`, `startDate`, `endDate`, `doctorId`)
- [ ] Response structure (what fields are returned)
- [ ] Example query that works in your GraphQL Playground

#### Patients (for future tools)
- [ ] Query for getting patient information
- [ ] Query for searching patients
- [ ] Patient data structure

#### Other Operations (for future tools)
- [ ] Mutation for creating appointments
- [ ] Mutation for sending reminders/notifications
- [ ] Query for lab results
- [ ] Query for prescriptions

### 2. Authentication

- [ ] How do you authenticate GraphQL requests?
  - Bearer token in header?
  - API key?
  - Session-based?
  - Other?
- [ ] Do you have a token/credentials I can use for testing?
- [ ] Is authentication required for all queries or only mutations?

### 3. Doctor Context

- [ ] How do we identify which doctor is making the request?
  - Is `doctorId` passed in the API request?
  - Is it extracted from the auth token?
  - Should it be a required parameter?
- [ ] Do you have a test doctor ID I can use?

### 4. GraphQL Endpoint

- [ ] Confirm the endpoint: `http://localhost:3000/graphql`
- [ ] Is it accessible from the agent server?
- [ ] Any CORS configuration needed?

### 5. Example Queries

Please provide **working examples** from your GraphQL Playground:

```graphql
# Example: Get appointments for today
query {
  # Your actual query here
}

# Example: Get appointment count
query {
  # Your actual query here
}
```

### 6. Business Rules (Optional but helpful)

- [ ] Appointment duration (default: 30 minutes?)
- [ ] Clinic working hours
- [ ] Any special rules for appointment creation
- [ ] Reminder timing preferences

## 🚀 Next Steps

Once you provide:
1. The exact GraphQL query for appointment count
2. Authentication method
3. Doctor identification method

I will:
1. Update the appointment tool with the correct query
2. Configure authentication
3. Test the integration
4. Add more tools (patients, lab results, etc.)

## 📝 Quick Test

You can test the current implementation by:

1. Update `.env` with your GraphQL endpoint and token
2. Run: `npm install` (to install graphql-request)
3. Start server: `npm run dev`
4. Test: 
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -d '{"message": "How many appointments do I have today?"}'
```

The tool will try multiple query patterns, but it will work best once you provide the exact query structure.

