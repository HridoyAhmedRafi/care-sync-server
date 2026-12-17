import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import { PROVIDER_COLLECTION, type ProviderDocument } from "./provider.interface.js";

export function providersCollection(): Collection<ProviderDocument> {
  return getDatabase().collection<ProviderDocument>(PROVIDER_COLLECTION);
}
