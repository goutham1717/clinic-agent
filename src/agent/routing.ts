import { AIMessage } from "@langchain/core/messages";
import { AgentState } from "../types";

/**
 * Determines the next step in the agent workflow
 * Returns "tools" if tool execution is needed, "end" otherwise
 */
export function shouldContinue(state: AgentState): string {
  const lastMessage = state.messages[state.messages.length - 1];
  
  if (lastMessage instanceof AIMessage) {
    const toolCalls = lastMessage.tool_calls || [];
    if (toolCalls.length > 0) {
      return "tools";
    }
  }
  
  return "end";
}

