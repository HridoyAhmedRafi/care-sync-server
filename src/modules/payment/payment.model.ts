import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  STRIPE_EVENT_COLLECTION,
  TRANSACTION_COLLECTION,
  type StripeEventDocument,
  type TransactionDocument,
} from "./payment.interface.js";

export function transactionsCollection(): Collection<TransactionDocument> {
  return getDatabase().collection<TransactionDocument>(TRANSACTION_COLLECTION);
}

export function stripeEventsCollection(): Collection<StripeEventDocument> {
  return getDatabase().collection<StripeEventDocument>(STRIPE_EVENT_COLLECTION);
}
