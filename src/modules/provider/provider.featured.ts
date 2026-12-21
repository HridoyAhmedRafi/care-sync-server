import type { Filter, Sort } from "mongodb";
import type { ProviderDocument } from "./provider.interface.js";

export const FEATURED_SPECIALISTS_DEFAULT_LIMIT = 6;
export const FEATURED_SPECIALISTS_MAX_LIMIT = 12;

const FEATURED_ELIGIBLE_FILTER: Filter<ProviderDocument> = {
  providerType: "doctor",
  verificationStatus: "approved",
  isActive: true,
};

const FEATURED_RATED_FILTER: Filter<ProviderDocument> = {
  ...FEATURED_ELIGIBLE_FILTER,
  ratingCount: { $gt: 0 },
};

const FEATURED_UNRATED_FILTER: Filter<ProviderDocument> = {
  ...FEATURED_ELIGIBLE_FILTER,
  ratingCount: { $not: { $gt: 0 } },
};

const FEATURED_RATED_SORT: Sort = {
  ratingAverage: -1,
  ratingCount: -1,
  experienceYears: -1,
  createdAt: -1,
  _id: 1,
};

const FEATURED_UNRATED_SORT: Sort = {
  experienceYears: -1,
  createdAt: -1,
  _id: 1,
};

export function normalizeFeaturedSpecialistsLimit(limit: number): number {
  return Math.min(Math.max(Math.trunc(limit), 1), FEATURED_SPECIALISTS_MAX_LIMIT);
}

interface FeaturedProviderCursor {
  sort(sort: Sort): FeaturedProviderCursor;
  limit(limit: number): FeaturedProviderCursor;
  toArray(): Promise<ProviderDocument[]>;
}

export interface FeaturedProviderSource {
  find(filter: Filter<ProviderDocument>): FeaturedProviderCursor;
}

export async function queryFeaturedSpecialistDocs(
  source: FeaturedProviderSource,
  limit = FEATURED_SPECIALISTS_DEFAULT_LIMIT,
): Promise<ProviderDocument[]> {
  const safeLimit = normalizeFeaturedSpecialistsLimit(limit);
  const rated = await source
    .find(FEATURED_RATED_FILTER)
    .sort(FEATURED_RATED_SORT)
    .limit(safeLimit)
    .toArray();

  if (rated.length >= safeLimit) {
    return rated;
  }

  const unrated = await source
    .find(FEATURED_UNRATED_FILTER)
    .sort(FEATURED_UNRATED_SORT)
    .limit(safeLimit - rated.length)
    .toArray();

  return [...rated, ...unrated];
}
