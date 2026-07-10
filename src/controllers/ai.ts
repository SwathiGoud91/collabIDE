import { Response } from "express";
import { AuthRequest } from "../middlewares/auth.ts";
import { GoogleGenAI, Type } from "@google/genai";

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required. Please set it in Settings > Secrets.");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

/**
 * Chat with Gemini about the active project / file
 */
export const chatWithAI = async (req: AuthRequest, res: Response) => {
  try {
    const { prompt, activeFileCode, activeFileName, history } = req.body;

    if (!prompt) {
      return res.status(400).json({ success: false, message: "Prompt is required" });
    }

    const ai = getGeminiClient();

    // Prepare contents array with history and current prompt
    const contents: any[] = [];

    // Inject system instructions or system context first
    let systemInstruction = "You are CollabIDE Copilot, an expert AI software developer embedded in a real-time collaborative development environment.";
    systemInstruction += " Answer the user's questions clearly, accurately, and concisely. When outputting code, always use appropriate markdown code blocks.";

    if (activeFileName && activeFileCode) {
      systemInstruction += `\n\nThe user is currently viewing the file named "${activeFileName}" containing the following code:\n\`\`\`\n${activeFileCode}\n\`\`\`\nUse this code context to answer their questions accurately.`;
    }

    // Add chat history if present
    if (history && Array.isArray(history)) {
      for (const turn of history) {
        if (turn.role === "user" || turn.role === "model") {
          contents.push({
            role: turn.role,
            parts: [{ text: turn.text }],
          });
        }
      }
    }

    // Add current user prompt
    contents.push({
      role: "user",
      parts: [{ text: prompt }],
    });

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents,
      config: {
        systemInstruction,
        temperature: 0.2,
      },
    });

    const reply = response.text || "No response received from Gemini.";

    res.json({ success: true, reply });
  } catch (error: any) {
    console.error("Error in chatWithAI:", error);
    res.status(500).json({
      success: false,
      message: error.message || "An error occurred while communicating with Gemini.",
    });
  }
};

/**
 * Explain a runtime error / compilation failure
 */
export const explainError = async (req: AuthRequest, res: Response) => {
  try {
    const { code, error, language } = req.body;

    if (!error) {
      return res.status(400).json({ success: false, message: "Error message is required" });
    }

    const ai = getGeminiClient();

    const prompt = `I am running some ${language || "code"} and encountered a runtime/compilation error.
    
Here is my code:
\`\`\`${language || ""}
${code || "No code provided"}
\`\`\`

Here is the error message:
\`\`\`
${error}
\`\`\`

Please:
1. Explain clearly and concisely what went wrong.
2. Identify the exact root cause of this error in the code.
3. Suggest the corrected code block or how to fix it.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are an expert compiler and runtime error diagnostician. Provide clear, straightforward explanations and direct fixes.",
        temperature: 0.1,
      },
    });

    res.json({ success: true, explanation: response.text || "Failed to analyze error." });
  } catch (error: any) {
    console.error("Error in explainError:", error);
    res.status(500).json({
      success: false,
      message: error.message || "An error occurred while communicating with Gemini.",
    });
  }
};

/**
 * Refactor active code with specific instruction
 */
export const refactorCode = async (req: AuthRequest, res: Response) => {
  try {
    const { code, instruction, language } = req.body;

    if (!code) {
      return res.status(400).json({ success: false, message: "Code to refactor is required" });
    }
    if (!instruction) {
      return res.status(400).json({ success: false, message: "Refactoring instruction is required" });
    }

    const ai = getGeminiClient();

    const prompt = `Refactor the following ${language || "code"} according to the instructions.

Instructions: ${instruction}

Code:
\`\`\`${language || ""}
${code}
\`\`\``;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: prompt,
      config: {
        systemInstruction: "You are an elite code generator and refactoring expert. Modify the code strictly as requested. Maintain syntax compatibility and efficiency.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            refactoredCode: {
              type: Type.STRING,
              description: "The complete refactored/modified code. Do not truncate.",
            },
            explanation: {
              type: Type.STRING,
              description: "A bulleted summary of changes made and why.",
            },
          },
          required: ["refactoredCode", "explanation"],
        },
        temperature: 0.2,
      },
    });

    const resultText = response.text;
    if (!resultText) {
      throw new Error("Empty response received from the Gemini model.");
    }

    const parsed = JSON.parse(resultText);

    res.json({
      success: true,
      refactoredCode: parsed.refactoredCode,
      explanation: parsed.explanation,
    });
  } catch (error: any) {
    console.error("Error in refactorCode:", error);
    res.status(500).json({
      success: false,
      message: error.message || "An error occurred while communicating with Gemini.",
    });
  }
};
