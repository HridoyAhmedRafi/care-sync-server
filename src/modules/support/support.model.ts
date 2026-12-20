import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  SUPPORT_TICKET_COLLECTION,
  type SupportTicketDocument,
} from "./support.interface.js";

export function supportTicketsCollection(): Collection<SupportTicketDocument> {
  return getDatabase().collection<SupportTicketDocument>(
    SUPPORT_TICKET_COLLECTION,
  );
}
