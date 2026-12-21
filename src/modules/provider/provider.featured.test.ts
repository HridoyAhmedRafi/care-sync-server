import assert from "node:assert/strict";
import test from "node:test";
import { ObjectId, type Filter, type Sort } from "mongodb";
import {
  queryFeaturedSpecialistDocs,
  type FeaturedProviderSource,
} from "./provider.featured.js";
import type { ProviderDocument } from "./provider.interface.js";

type FeaturedFields = Pick<
  ProviderDocument,
  | "_id"
  | "providerType"
  | "verificationStatus"
  | "isActive"
  | "ratingAverage"
  | "ratingCount"
  | "experienceYears"
  | "createdAt"
  | "name"
>;

function makeDoctor(
  id: string,
  overrides: Partial<FeaturedFields> = {},
): ProviderDocument {
  return {
    _id: new ObjectId(id.padStart(24, "0")),
    providerType: "doctor",
    verificationStatus: "approved",
    isActive: true,
    ratingAverage: 0,
    ratingCount: 0,
    experienceYears: 0,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    name: `Doctor ${id}`,
    ...overrides,
  } as ProviderDocument;
}

function matchesCondition(value: unknown, condition: unknown): boolean {
  if (condition !== null && typeof condition === "object" && !(condition instanceof Date) && !(condition instanceof ObjectId)) {
    for (const [operator, operand] of Object.entries(condition)) {
      if (operator === "$gt") {
        if (!(typeof value === "number" && value > (operand as number))) {
          return false;
        }
      } else if (operator === "$not") {
        if (matchesCondition(value, operand)) return false;
      } else {
        throw new Error(`Unsupported test filter operator: ${operator}`);
      }
    }
    return true;
  }
  return value === condition;
}

function matchesFilter(doc: ProviderDocument, filter: Filter<ProviderDocument>): boolean {
  return Object.entries(filter).every(([key, condition]) =>
    matchesCondition((doc as unknown as Record<string, unknown>)[key], condition),
  );
}

function compareValues(a: unknown, b: unknown): number {
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime();
  if (a instanceof ObjectId && b instanceof ObjectId) {
    return a.toHexString().localeCompare(b.toHexString());
  }
  if (typeof a === "number" && typeof b === "number") return a - b;
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b);
  if (a === b) return 0;
  return a === undefined || a === null ? -1 : 1;
}

function sortDocuments(docs: ProviderDocument[], sort: Sort): ProviderDocument[] {
  const entries = Object.entries(sort) as [keyof ProviderDocument, 1 | -1][];
  return [...docs].sort((left, right) => {
    for (const [key, direction] of entries) {
      const result = compareValues(left[key], right[key]);
      if (result !== 0) return result * direction;
    }
    return 0;
  });
}

function createSource(docs: ProviderDocument[]): FeaturedProviderSource {
  return {
    find(filter) {
      const matched = docs.filter((doc) => matchesFilter(doc, filter));
      let result = matched;
      const cursor = {
        sort(sort: Sort) {
          result = sortDocuments(result, sort);
          return cursor;
        },
        limit(limit: number) {
          result = result.slice(0, limit);
          return cursor;
        },
        async toArray() {
          return result;
        },
      };
      return cursor;
    },
  };
}

function names(docs: ProviderDocument[]): string[] {
  return docs.map((doc) => doc.name);
}

test("featured specialists return the top 6 rated doctors ordered by rating priority", async () => {
  const docs = [
    makeDoctor("1", { name: "five-low-count", ratingAverage: 5, ratingCount: 1, experienceYears: 20 }),
    makeDoctor("2", { name: "five-high-count", ratingAverage: 5, ratingCount: 4, experienceYears: 1 }),
    makeDoctor("3", { name: "four-nine-senior", ratingAverage: 4.9, ratingCount: 3, experienceYears: 15 }),
    makeDoctor("4", { name: "four-nine-junior", ratingAverage: 4.9, ratingCount: 3, experienceYears: 5 }),
    makeDoctor("5", { name: "four-five", ratingAverage: 4.5, ratingCount: 10, experienceYears: 2 }),
    makeDoctor("6", { name: "four-zero", ratingAverage: 4, ratingCount: 2, experienceYears: 8 }),
    makeDoctor("7", { name: "three-five", ratingAverage: 3.5, ratingCount: 5, experienceYears: 12 }),
    makeDoctor("8", { name: "four-eight", ratingAverage: 4.8, ratingCount: 1, experienceYears: 7 }),
    makeDoctor("9", { name: "four-seven", ratingAverage: 4.7, ratingCount: 2, experienceYears: 9 }),
    makeDoctor("10", { name: "four-nine-tie", ratingAverage: 4.9, ratingCount: 3, experienceYears: 5 }),
  ];
  // Make the experience/createdAt/_id tie-break deterministic for the two 4.9/3/5 doctors.
  docs[3]!.createdAt = new Date("2026-02-01T00:00:00.000Z");
  docs[9]!.createdAt = new Date("2026-01-15T00:00:00.000Z");

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(result.length, 6);
  assert.deepEqual(names(result), [
    "five-high-count",
    "five-low-count",
    "four-nine-senior",
    "four-nine-junior",
    "four-nine-tie",
    "four-eight",
  ]);
});

test("featured specialists return all 6 when exactly 6 rated doctors exist", async () => {
  const docs = Array.from({ length: 6 }, (_, index) =>
    makeDoctor(String(index + 1), {
      name: `rated-${index + 1}`,
      ratingAverage: 3 + index * 0.2,
      ratingCount: index + 1,
      experienceYears: index,
    }),
  );
  docs.push(
    makeDoctor("20", { name: "unrated-senior", experienceYears: 40 }),
    makeDoctor("21", { name: "unrated-junior", experienceYears: 1 }),
  );

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(result.length, 6);
  assert.ok(result.every((doc) => doc.ratingCount > 0));
  assert.deepEqual(names(result), [
    "rated-6",
    "rated-5",
    "rated-4",
    "rated-3",
    "rated-2",
    "rated-1",
  ]);
});

test("featured specialists fill remaining slots with unrated doctors after 4 rated", async () => {
  const docs = [
    makeDoctor("1", { name: "rated-1", ratingAverage: 4.5, ratingCount: 2, experienceYears: 1 }),
    makeDoctor("2", { name: "rated-2", ratingAverage: 4.9, ratingCount: 1, experienceYears: 2 }),
    makeDoctor("3", { name: "rated-3", ratingAverage: 4.7, ratingCount: 3, experienceYears: 3 }),
    makeDoctor("4", { name: "rated-4", ratingAverage: 4.8, ratingCount: 4, experienceYears: 4 }),
    makeDoctor("5", { name: "unrated-senior", experienceYears: 25 }),
    makeDoctor("6", { name: "unrated-mid", experienceYears: 15 }),
    makeDoctor("7", { name: "unrated-junior", experienceYears: 5 }),
  ];

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(result.length, 6);
  assert.deepEqual(names(result), [
    "rated-2",
    "rated-4",
    "rated-3",
    "rated-1",
    "unrated-senior",
    "unrated-mid",
  ]);
});

test("featured specialists show 1 rated doctor first then 5 unrated doctors", async () => {
  const docs = [
    makeDoctor("1", { name: "rated-only", ratingAverage: 4.2, ratingCount: 1, experienceYears: 1 }),
    ...Array.from({ length: 6 }, (_, index) =>
      makeDoctor(String(index + 2), {
        name: `unrated-${index + 1}`,
        experienceYears: index * 3,
      }),
    ),
  ];

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(result.length, 6);
  assert.deepEqual(names(result), [
    "rated-only",
    "unrated-6",
    "unrated-5",
    "unrated-4",
    "unrated-3",
    "unrated-2",
  ]);
});

test("featured specialists return 6 unrated doctors ordered by experience when none are rated", async () => {
  const docs = [
    makeDoctor("1", { name: "unrated-low", experienceYears: 1 }),
    makeDoctor("2", { name: "unrated-high", experienceYears: 30 }),
    makeDoctor("3", { name: "unrated-mid-a", experienceYears: 10 }),
    makeDoctor("4", { name: "unrated-mid-b", experienceYears: 10, createdAt: new Date("2026-02-01T00:00:00.000Z") }),
    makeDoctor("5", { name: "unrated-mid-c", experienceYears: 10, createdAt: new Date("2026-03-01T00:00:00.000Z") }),
    makeDoctor("6", { name: "unrated-entry", experienceYears: 2 }),
    makeDoctor("7", { name: "unrated-extra", experienceYears: 5 }),
    makeDoctor("8", { name: "unrated-extra-low", experienceYears: 0 }),
  ];

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(result.length, 6);
  assert.deepEqual(names(result), [
    "unrated-high",
    "unrated-mid-c",
    "unrated-mid-b",
    "unrated-mid-a",
    "unrated-extra",
    "unrated-entry",
  ]);
});

test("featured specialists exclude ineligible providers even with high ratings", async () => {
  const docs = [
    makeDoctor("1", { name: "eligible-rated", ratingAverage: 3.5, ratingCount: 1 }),
    makeDoctor("2", { name: "pending", verificationStatus: "pending", ratingAverage: 5, ratingCount: 100 }),
    makeDoctor("3", { name: "rejected", verificationStatus: "rejected", ratingAverage: 5, ratingCount: 100 }),
    makeDoctor("4", { name: "suspended", verificationStatus: "suspended", ratingAverage: 5, ratingCount: 100 }),
    makeDoctor("5", { name: "inactive", isActive: false, ratingAverage: 5, ratingCount: 100 }),
    makeDoctor("6", { name: "clinic", providerType: "clinic", ratingAverage: 5, ratingCount: 100 }),
    makeDoctor("7", { name: "eligible-unrated", experienceYears: 4 }),
    makeDoctor("8", { name: "unrated-missing-count", ratingCount: undefined as unknown as number, experienceYears: 9 }),
  ];

  const result = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.deepEqual(names(result), [
    "eligible-rated",
    "unrated-missing-count",
    "eligible-unrated",
  ]);
});

test("a doctor receiving their first rating enters the featured list and evicts the lowest-priority doctor", async () => {
  const docs = Array.from({ length: 6 }, (_, index) =>
    makeDoctor(String(index + 1), {
      name: `rated-${index + 1}`,
      ratingAverage: 4 + index * 0.1,
      ratingCount: 2,
      experienceYears: index,
    }),
  );
  const newcomer = makeDoctor("7", {
    name: "newcomer",
    ratingAverage: 0,
    ratingCount: 0,
    experienceYears: 30,
  });
  docs.push(newcomer);

  const before = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.ok(!names(before).includes("newcomer"));
  assert.deepEqual(names(before), [
    "rated-6",
    "rated-5",
    "rated-4",
    "rated-3",
    "rated-2",
    "rated-1",
  ]);

  newcomer.ratingAverage = 5;
  newcomer.ratingCount = 1;

  const after = await queryFeaturedSpecialistDocs(createSource(docs));
  assert.equal(after.length, 6);
  assert.equal(after[0]?.name, "newcomer");
  assert.ok(!names(after).includes("rated-1"));
  assert.deepEqual(names(after), [
    "newcomer",
    "rated-6",
    "rated-5",
    "rated-4",
    "rated-3",
    "rated-2",
  ]);
});
