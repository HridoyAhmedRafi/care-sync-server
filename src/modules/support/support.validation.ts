import { z } from "zod";

export const SUPPORT_TICKET_MAX_MESSAGE_LENGTH = 4000;

export const createSupportTicketSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(120, "Name must be at most 120 characters"),
    email: z
      .string()
      .trim()
      .max(254, "Email must be at most 254 characters")
      .email("Enter a valid email address"),
    subject: z
      .string()
      .trim()
      .min(3, "Subject must be at least 3 characters")
      .max(160, "Subject must be at most 160 characters"),
    message: z
      .string()
      .trim()
      .min(10, "Message must be at least 10 characters")
      .max(
        SUPPORT_TICKET_MAX_MESSAGE_LENGTH,
        `Message must be at most ${SUPPORT_TICKET_MAX_MESSAGE_LENGTH} characters`,
      ),
  })
  .strict();

export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;
