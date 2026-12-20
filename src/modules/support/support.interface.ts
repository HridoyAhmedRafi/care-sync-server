import type { ObjectId } from "mongodb";

export const SUPPORT_TICKET_COLLECTION = "support_tickets";

export type SupportTicketStatus = "open" | "in-progress" | "resolved" | "closed";

export interface SupportTicketDocument {
  _id: ObjectId;
  code: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface SupportTicketDTO {
  id: string;
  code: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: SupportTicketStatus;
  createdAt: string;
  updatedAt: string;
}
