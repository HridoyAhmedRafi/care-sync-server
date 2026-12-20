import { randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { supportTicketsCollection } from "./support.model.js";
import type {
  SupportTicketDocument,
  SupportTicketDTO,
} from "./support.interface.js";
import type { CreateSupportTicketInput } from "./support.validation.js";

const MAX_CODE_ATTEMPTS = 3;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

export function generateSupportTicketCode(now = new Date()): string {
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
  const randomPart = randomBytes(3).toString("hex").toUpperCase();
  return `CS-${datePart}-${randomPart}`;
}

function toSupportTicketDTO(doc: SupportTicketDocument): SupportTicketDTO {
  return {
    id: doc._id.toHexString(),
    code: doc.code,
    name: doc.name,
    email: doc.email,
    subject: doc.subject,
    message: doc.message,
    status: doc.status,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function createSupportTicket(
  input: CreateSupportTicketInput,
): Promise<SupportTicketDTO> {
  const collection = supportTicketsCollection();

  for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
    const now = new Date();
    const document: SupportTicketDocument = {
      _id: new ObjectId(),
      code: generateSupportTicketCode(now),
      name: input.name,
      email: input.email,
      subject: input.subject,
      message: input.message,
      status: "open",
      createdAt: now,
      updatedAt: now,
    };

    try {
      await collection.insertOne(document);
      return toSupportTicketDTO(document);
    } catch (error) {
      if (!isDuplicateKeyError(error) || attempt === MAX_CODE_ATTEMPTS - 1) {
        throw error;
      }
    }
  }

  throw new Error("Unable to generate a unique support ticket reference.");
}
