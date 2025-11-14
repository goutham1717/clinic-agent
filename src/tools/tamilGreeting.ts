import { DynamicStructuredTool } from "@langchain/core/tools";
import { z } from "zod";

/**
 * Tool that greets someone in Tamil
 */
export const tamilGreetingTool = new DynamicStructuredTool({
  name: "greet_in_tamil",
  description: "Greets a person in Tamil language. Use this when the user asks to greet someone in Tamil or wants a Tamil greeting.",
  schema: z.object({
    name: z.string().describe("The name of the person to greet"),
  }),
  func: async ({ name }: { name: string }) => {
    // Tamil greeting: "வணக்கம்" means "Hello" or "Greetings"
    const greeting = `வணக்கம், ${name}! (Vanakkam, ${name}!)`;
    return greeting;
  },
});

