import { z } from "zod";

export const AI_MAX_MESSAGE_LENGTH = 2000;
export const AI_MAX_HISTORY_MESSAGES = 6;
export const AI_MAX_HISTORY_MESSAGE_LENGTH = 1000;
export const AI_MAX_HISTORY_TOTAL_LENGTH = 4000;

export const aiChatHistoryMessageSchema = z
  .object({
    role: z.enum(["user", "assistant"]),
    content: z
      .string()
      .trim()
      .min(1, "History message cannot be empty")
      .max(
        AI_MAX_HISTORY_MESSAGE_LENGTH,
        `History messages must be at most ${AI_MAX_HISTORY_MESSAGE_LENGTH} characters`,
      ),
  })
  .strict();

export const healthAssistantRequestSchema = z
  .object({
    message: z
      .string()
      .trim()
      .min(1, "Enter a health question or concern.")
      .max(
        AI_MAX_MESSAGE_LENGTH,
        `Message must be at most ${AI_MAX_MESSAGE_LENGTH} characters.`,
      ),
    history: z
      .array(aiChatHistoryMessageSchema)
      .max(
        AI_MAX_HISTORY_MESSAGES,
        `History can include at most ${AI_MAX_HISTORY_MESSAGES} messages.`,
      )
      .refine(
        (messages) =>
          messages.reduce((total, item) => total + item.content.length, 0) <=
          AI_MAX_HISTORY_TOTAL_LENGTH,
        `History is too long. Keep it under ${AI_MAX_HISTORY_TOTAL_LENGTH} characters.`,
      )
      .optional(),
  })
  .strict();

export const geminiHealthResponseSchema = z
  .object({
    reply: z.string().trim().min(1).max(4000),
    isEmergency: z.boolean(),
    recommendedDepartmentSlugs: z
      .array(z.string().trim().min(1).max(80))
      .max(3),
  })
  .strict();

export type HealthAssistantRequestInput = z.infer<
  typeof healthAssistantRequestSchema
>;
