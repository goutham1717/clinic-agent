import { Request, Response } from "express";
import { HumanMessage, AIMessage, BaseMessage } from "@langchain/core/messages";
import { AgentRequest, AgentResponse } from "../types";
import { createWorkflow } from "../agent";
import { runWithAuthContext } from "../services/graphql";

// Create workflow instance
const graphApp = createWorkflow();

/**
 * Health check endpoint
 */
export function healthCheck(_req: Request, res: Response) {
  res.json({ status: "ok" });
}

/**
 * Main agent endpoint - handles doctor queries
 */
export async function agentHandler(req: Request, res: Response) {
  const { message, history }: AgentRequest = req.body ?? {};

  if (!message || typeof message !== "string") {
    return res.status(400).json({ 
      error: "Request body must include a string 'message'." 
    });
  }

  // Build message history
  const messages: BaseMessage[] = [];

  if (Array.isArray(history)) {
    for (const item of history) {
      if (!item || typeof item !== "object") continue;
      const { role, content } = item as { role?: string; content?: string };
      if (!role || !content) continue;
      
      if (role === "user") {
        messages.push(new HumanMessage(content));
      } else if (role === "assistant") {
        messages.push(new AIMessage(content));
      }
    }
  }

  // Add current user message
  messages.push(new HumanMessage(message));

  const authContext = {
    authorization: req.headers.authorization,
    cookie: req.headers.cookie,
  };

  try {
    // Invoke the agent workflow
    const result = await runWithAuthContext(authContext, () =>
      graphApp.invoke({ messages })
    );
    const lastMessage = result.messages[result.messages.length - 1];
    
    // Extract reply content
    let replyContent = "";
    if (typeof lastMessage.content === "string") {
      replyContent = lastMessage.content;
    } else if (Array.isArray(lastMessage.content)) {
      // Handle array content (e.g., AIMessage with tool_use)
      replyContent = lastMessage.content
        .filter((part: any) => part.type === "text")
        .map((part: any) => part.text)
        .join("\n");
    }
    
    const response: AgentResponse = {
      reply: replyContent || "",
    };
    
    res.json(response);
  } catch (error) {
    console.error("Agent invocation error", error);
    if (error instanceof Error) {
      return res.status(500).json({ error: error.message });
    }
    return res.status(500).json({ error: "Unknown error" });
  }
}

