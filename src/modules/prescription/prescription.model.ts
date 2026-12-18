import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  PRESCRIPTION_COLLECTION,
  type PrescriptionDocument,
} from "./prescription.interface.js";

export function prescriptionsCollection(): Collection<PrescriptionDocument> {
  return getDatabase().collection<PrescriptionDocument>(PRESCRIPTION_COLLECTION);
}
