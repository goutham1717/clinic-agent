# Clinic Management AI Assistant

An AI assistant built with LangGraph, LangChain, and Claude LLM to help doctors manage clinic operations efficiently.

## Features

- **Appointment Management**: Query appointment counts for today, tomorrow, this week, or custom date ranges
- **GraphQL Integration**: Direct integration with NestJS GraphQL backend (EMR/EHR system)
- **Modular Architecture**: Clean, organized codebase with separated concerns
- **REST API**: Express.js server for React frontend integration

## Tech Stack

- **LangGraph**: Agent orchestration
- **LangChain**: LLM framework and tools
- **Claude (Anthropic)**: Large language model
- **TypeScript**: Type-safe development
- **Express.js**: REST API server
- **GraphQL**: Backend communication via `graphql-request`

## Setup

### 1. Install Dependencies

```bash
npm install
```

### 2. Environment Variables

Create a `.env` file in the root directory:

```env
# Anthropic API Configuration
ANTHROPIC_API_KEY=your_anthropic_api_key_here
ANTHROPIC_LLM_MODEL=claude-3-5-haiku-20241022

# GraphQL Backend Configuration
GRAPHQL_ENDPOINT=http://localhost:3000/graphql
GRAPHQL_TOKEN=your_jwt_token_here

# Clinic Configuration
CLINIC_ID=your_clinic_id_here

# LangSmith (Optional - for tracing and monitoring)
LANGSMITH_TRACING=true
LANGSMITH_ENDPOINT=https://api.smith.langchain.com
LANGSMITH_API_KEY=your_langsmith_api_key_here
LANGSMITH_PROJECT=your_project_name
```

### 3. Build and Run

```bash
# Development mode (with hot reload)
npm run dev

# Production mode
npm run build
npm start
```

The server will start on port **3003**.

## Docker Deployment

### Quick Start with Docker

1. **Create `.env` file** with your configuration (see Environment Variables section above)

2. **Build and run with Docker Compose:**
   ```bash
   docker-compose up -d
   ```

3. **View logs:**
   ```bash
   docker-compose logs -f
   ```

4. **Stop the container:**
   ```bash
   docker-compose down
   ```

### Using Makefile

For convenience, use the provided Makefile:

```bash
make build    # Build the Docker image
make up       # Start the container
make logs     # View logs
make down     # Stop the container
make test     # Test health endpoint
make help     # Show all available commands
```

### Manual Docker Build

```bash
# Build the image
docker build -t clinic-agent .

# Run the container
docker run -d \
  --name clinic-agent \
  -p 3003:3003 \
  --env-file .env \
  clinic-agent
```

### Docker Environment Variables

All environment variables from your `.env` file will be passed to the container. Make sure to set:

- `ANTHROPIC_API_KEY` - Required
- `DATABASE_URL` - Required (or individual DB_* variables)
- `GRAPHQL_ENDPOINT` - Required
- `LANGSMITH_PROJECT` - Optional (for tracing)

See `DOCKER.md` for detailed Docker documentation.

## API Endpoints

### Health Check

```bash
curl http://localhost:3003/clinic-agent/api/health
```

### Agent Chat

```bash
curl -X POST http://localhost:3003/clinic-agent/api/agent \
  -H "Content-Type: application/json" \
  -d '{
    "message": "How many appointments do I have today?",
    "history": []
  }'
```

**Request Body:**
```json
{
  "message": "Your question here",
  "history": [
    {
      "role": "user",
      "content": "Previous user message"
    },
    {
      "role": "assistant",
      "content": "Previous assistant response"
    }
  ]
}
```

**Response:**
```json
{
  "reply": "You have 5 appointments today."
}
```

## Available Tools

### 1. Get Appointment Count

The agent can query appointment counts using the `get_appointment_count` tool.

**Example Queries:**
- "How many appointments do I have today?"
- "What's my appointment count for tomorrow?"
- "How many appointments this week?"
- "Show me appointments for next week"

**Tool Parameters:**
- `period`: "today" | "tomorrow" | "this_week" | "next_week" | "custom"
- `startDate`: (optional) ISO date string for custom period
- `endDate`: (optional) ISO date string for custom period
- `clinicId`: (optional) Clinic ID (defaults to CLINIC_ID env var)
- `channel`: (optional) Filter by channel ("ALL", "ONLINE", "WALKIN", "PHONE")
- `doctorId`: (optional) Filter by specific doctor ID

## Project Structure

```
clinic-agent/
├── src/
│   ├── agent/           # LangGraph agent logic
│   │   ├── nodes.ts     # Agent and tool nodes
│   │   ├── routing.ts   # Conditional routing
│   │   └── workflow.ts  # Workflow assembly
│   ├── config/          # Configuration
│   │   └── model.ts     # LLM model setup
│   ├── server/          # Express server
│   │   ├── index.ts     # Server setup
│   │   └── routes.ts    # API routes
│   ├── services/        # External services
│   │   └── graphql.ts   # GraphQL client
│   ├── tools/           # LangChain tools
│   │   ├── appointments.ts
│   │   └── index.ts
│   ├── types/           # TypeScript types
│   │   └── index.ts
│   └── index.ts         # Entry point
├── .env                 # Environment variables (not in git)
├── package.json
├── tsconfig.json
└── README.md
```

## GraphQL Integration

The assistant integrates with your NestJS GraphQL backend using the following queries:

### Get Appointment Count

```graphql
query GetAppointmentCount($clinic_id: String!, $duration: String!, $channel: String!) {
  getAppointmentCount(clinic_id: $clinic_id, duration: $duration, channel: $channel) {
    appointmentcount
    day
  }
}
```

### Get Appointments (Detailed)

```graphql
query GetAppointments($clinic_id: String!, $doctor_id: String!, $startTime: String!, $endTime: String!) {
  getAppointments(clinic_id: $clinic_id, doctor_id: $doctor_id, startTime: $startTime, endTime: $endTime) {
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

## Authentication

The GraphQL client uses Bearer token authentication. Set your JWT token in the `GRAPHQL_TOKEN` environment variable.

The token is automatically included in all GraphQL requests as:
```
Authorization: Bearer <GRAPHQL_TOKEN>
```

## Development

### Adding New Tools

1. Create a new tool file in `src/tools/`
2. Export the tool using `DynamicStructuredTool`
3. Add it to `src/tools/index.ts`
4. The tool will automatically be available to the agent

Example:

```typescript
import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

export const myNewTool = new DynamicStructuredTool({
  name: "my_tool",
  description: "Tool description",
  schema: z.object({
    param: z.string().describe("Parameter description"),
  }),
  func: async ({ param }) => {
    // Tool implementation
    return "Result";
  },
});
```

## Testing

See `TEST_COMMANDS.md` for example curl commands to test the API.

## Troubleshooting

### GraphQL Errors

- Verify `GRAPHQL_ENDPOINT` is correct
- Check `GRAPHQL_TOKEN` is valid and not expired
- Ensure `CLINIC_ID` is set correctly
- Check GraphQL endpoint is accessible from the agent server

### Agent Not Using Tools

- Check tool descriptions are clear and specific
- Verify tool names match exactly
- Review system prompt in `src/config/model.ts`

## License

MIT

