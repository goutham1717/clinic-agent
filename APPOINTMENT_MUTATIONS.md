# Appointment Mutations - Create, Update, Delete ✅

## Overview

I've added comprehensive appointment management tools that allow the agent to create, update, and delete appointments for existing patients.

## Tools Added

### 1. **Create Appointment** (`create_appointment`)
- **Uses GraphQL `bookAppointment` mutation** (not direct SQL)
- **Automatically sends SMS and WhatsApp notifications** to patients
- Creates appointment with all business logic handled by the backend
- Validates patient exists before creating

**Key Features:**
- ✅ Uses GraphQL mutation (not SQL INSERT)
- ✅ Automatic SMS notifications
- ✅ Automatic WhatsApp notifications
- ✅ Patient validation
- ✅ Clinic ID extraction from JWT
- ✅ Proper error handling

**Parameters:**
- `patientProfileId` (required) - Patient's profile ID
- `doctorId` (required) - Doctor's ID
- `startTime` (required) - Appointment start time (ISO format)
- `serviceType` (required) - Type of service
- `channel` (optional) - "Offline" or "Online" (default: "Offline")
- `status` (optional) - Appointment status (default: "BK" - Booked)
- `clinicId` (optional) - Extracted from JWT if not provided
- `visitType` (optional) - Type of visit (default: "Regular")

**Note:** `endTime` is calculated automatically by the backend based on service duration.

### 2. **Update Appointment** (`update_appointment`)
- Updates existing appointment details
- Supports partial updates (only provided fields)
- Can update: startTime, endTime, status, serviceType, channel

**Parameters:**
- `appointmentId` (required) - Appointment ID (aid)
- `startTime` (optional) - New start time
- `endTime` (optional) - New end time
- `status` (optional) - New status
- `serviceType` (optional) - New service type
- `channel` (optional) - New channel
- `clinicId` (optional) - Extracted from JWT if not provided

### 3. **Delete Appointment** (`delete_appointment`)
- Deletes appointment from database
- Option to cancel instead of delete (marks as "CN" status)
- Validates appointment exists before deletion

**Parameters:**
- `appointmentId` (required) - Appointment ID (aid)
- `clinicId` (optional) - Extracted from JWT if not provided
- `cancelInstead` (optional) - If true, marks as cancelled instead of deleting (default: false)

## GraphQL Integration

The `create_appointment` tool uses the GraphQL mutation:

```graphql
mutation BookAppointment($appointmentInput: AppointmentDetailsDTO!) {
  bookAppointment(appointmentInput: $appointmentInput) {
    aid
    start_time
    end_time
    channel
    status
    service_type
    patientProfile {
      first_name
      last_name
      mobile
    }
  }
}
```

This mutation:
- Creates the appointment in the database
- Triggers SMS notification service
- Triggers WhatsApp notification service
- Handles all business logic and validations
- Returns the created appointment with patient details

## Usage Examples

### Create Appointment
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "message": "Create an appointment for Goutham Palani tomorrow at 2 PM for Consultation"
  }'
```

The agent will:
1. Find patient "Goutham Palani" using `get_patient_info`
2. Extract `patientProfileId`
3. Call `create_appointment` with:
   - patientProfileId
   - doctorId (from context or user)
   - startTime: tomorrow at 2 PM
   - serviceType: "Consultation"
4. GraphQL mutation creates appointment and sends SMS/WhatsApp
5. Returns confirmation with notification status

### Update Appointment
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "message": "Reschedule appointment ABC123 to tomorrow at 3 PM"
  }'
```

### Delete/Cancel Appointment
```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -d '{
    "message": "Cancel appointment ABC123"
  }'
```

## System Prompt Updates

The system prompt now includes:
- Instructions to use `create_appointment` for booking (with SMS/WhatsApp mention)
- Instructions to use `update_appointment` for rescheduling
- Instructions to use `delete_appointment` for cancellation
- Workflow for creating appointments (find patient first, then create)

## Files Modified

- `src/tools/appointment-mutations.ts` - New file with all three tools
- `src/tools/index.ts` - Added new tools to collection
- `src/config/model.ts` - Updated system prompt with appointment mutation workflows

## Benefits of Using GraphQL Mutation

✅ **Business Logic**: All validation and business rules handled by backend
✅ **Notifications**: Automatic SMS and WhatsApp sending
✅ **Consistency**: Uses same mutation as frontend/other clients
✅ **Error Handling**: Backend provides proper error messages
✅ **Future-Proof**: Any backend changes automatically reflected

## Next Steps

The agent can now:
- ✅ Query appointments (get_appointment_count)
- ✅ Create appointments with notifications (create_appointment via GraphQL)
- ✅ Update appointments (update_appointment)
- ✅ Delete/cancel appointments (delete_appointment)
- ✅ Get patient information (get_patient_info)
- ✅ Query revenue (get_revenue)

All appointment management operations are now available!

