import { BaseMessage, HumanMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { AgentState } from "../types";
import { createModel } from "../config/model";
import { clinicTools } from "../tools";

// Initialize model with tools
const model = createModel().bindTools(clinicTools);

/**
 * Agent node - processes messages and calls the LLM
 */
export async function agentNode(state: AgentState): Promise<AgentState> {
  // Get only messages that are safe to send (no incomplete tool call sequences)
  const messagesToSend: BaseMessage[] = [];
  
  for (let i = 0; i < state.messages.length; i++) {
    const msg = state.messages[i];
    const nextMsg = state.messages[i + 1];
    
    // If this is an AIMessage with tool_calls, check if next message is ToolMessage
    if (msg instanceof AIMessage && msg.tool_calls && msg.tool_calls.length > 0) {
      // Only include if ToolMessage follows immediately
      if (nextMsg instanceof ToolMessage) {
        messagesToSend.push(msg);
      }
      // Otherwise skip it (it will be handled after tool execution)
    } else if (msg instanceof ToolMessage) {
      // Only include ToolMessage if it follows an AIMessage with tool_calls
      const prevMsg = state.messages[i - 1];
      if (prevMsg instanceof AIMessage && prevMsg.tool_calls && prevMsg.tool_calls.length > 0) {
        messagesToSend.push(msg);
      }
    } else {
      // Regular messages (HumanMessage or AIMessage without tool_calls)
      messagesToSend.push(msg);
    }
  }
  
  // If last message is AIMessage with tool_calls, don't send to model yet
  const lastMsg = state.messages[state.messages.length - 1];
  if (lastMsg instanceof AIMessage && lastMsg.tool_calls && lastMsg.tool_calls.length > 0) {
    // Return state as-is, shouldContinue will route to tools
    return { messages: state.messages };
  }
  
  // Invoke model with cleaned messages
  const response = await model.invoke(messagesToSend);
  return {
    messages: [...state.messages, response],
  };
}

/**
 * Tool node - executes tools when the agent requests them
 */
export async function toolNode(state: AgentState): Promise<AgentState> {
  const lastMessage = state.messages[state.messages.length - 1];
  
  if (!(lastMessage instanceof AIMessage)) {
    return { messages: state.messages };
  }
  
  const toolCalls = lastMessage.tool_calls || [];
  const toolMessages: ToolMessage[] = [];
  
  for (const toolCall of toolCalls) {
    const toolName = toolCall.name;
    const toolArgs = toolCall.args || {};
    const toolCallId = toolCall.id;
    
    // Find the tool in our tool collection
    const tool = clinicTools.find(t => t.name === toolName);
    
    if (tool) {
      try {
        const result = await tool.invoke(toolArgs);
        toolMessages.push(
          new ToolMessage({
            content: String(result),
            tool_call_id: toolCallId,
          })
        );
      } catch (error) {
        toolMessages.push(
          new ToolMessage({
            content: `Error: ${error instanceof Error ? error.message : "Unknown error"}`,
            tool_call_id: toolCallId,
          })
        );
      }
    } else {
      toolMessages.push(
        new ToolMessage({
          content: `Error: Unknown tool ${toolName}`,
          tool_call_id: toolCallId,
        })
      );
    }
  }
  
  return {
    messages: [...state.messages, ...toolMessages],
  };
}

