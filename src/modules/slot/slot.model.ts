import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import { SLOT_COLLECTION, type SlotDocument } from "./slot.interface.js";

export function slotsCollection(): Collection<SlotDocument> {
  return getDatabase().collection<SlotDocument>(SLOT_COLLECTION);
}
