import { BaseMessage } from "@langchain/core/messages";

/**
 * Agent state interface for LangGraph
 */
export interface AgentState {
  messages: BaseMessage[];
}

/**
 * API request payload
 */
export interface AgentRequest {
  message: string;
  history?: Array<{
    role: "user" | "assistant";
    content: string;
  }>;
}

/**
 * API response payload
 */
export interface AgentResponse {
  reply: string;
}

