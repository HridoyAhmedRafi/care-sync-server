import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import { REVIEW_COLLECTION, type ReviewDocument } from "./review.interface.js";

export function reviewsCollection(): Collection<ReviewDocument> {
  return getDatabase().collection<ReviewDocument>(REVIEW_COLLECTION);
}
