import { z } from "zod";
import { paginationQuerySchema } from "../../utils/pagination.js";

const objectIdString = z
  .string()
  .trim()
  .regex(/^[a-fA-F0-9]{24}$/, "Invalid identifier");

const httpUrl = z
  .string()
  .trim()
  .url("Enter a valid URL")
  .refine((value) => /^https?:\/\//i.test(value), "Only http(s) URLs are allowed");

const providerFields = {
  providerType: z.enum(["doctor", "clinic"]),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(120, "Name must be at most 120 characters"),
  image: z.union([httpUrl, z.literal("")]).optional(),
  bio: z
    .string()
    .trim()
    .min(20, "Bio must be at least 20 characters")
    .max(2000, "Bio must be at most 2000 characters"),
  departmentIds: z
    .array(objectIdString)
    .min(1, "Select at least one department")
    .max(10, "Select at most 10 departments"),
  qualifications: z
    .array(z.string().trim().min(1).max(120))
    .max(20, "At most 20 qualifications are allowed"),
  licenseNumber: z
    .string()
    .trim()
    .min(3, "Registration or license number is required")
    .max(60, "Registration or license number must be at most 60 characters"),
  experienceYears: z
    .number()
    .int("Experience must be a whole number of years")
    .min(0, "Experience cannot be negative")
    .max(80, "Experience must be 80 years or fewer"),
  consultationFee: z
    .number()
    .min(0, "Consultation fee cannot be negative")
    .max(1_000_000, "Consultation fee is too large"),
  location: z
    .string()
    .trim()
    .min(2, "Location is required")
    .max(100, "Location must be at most 100 characters"),
  address: z.union([z.string().trim().max(300), z.literal("")]).optional(),
  consultationModes: z
    .array(z.enum(["in-person", "online"]))
    .min(1, "Choose at least one consultation mode"),
  clinicId: z.union([objectIdString, z.literal("")]).optional(),
  documentUrls: z.array(httpUrl).max(10, "At most 10 documents are allowed").optional(),
};

function refineDoctorFields(
  value: { providerType?: "doctor" | "clinic"; qualifications?: string[] },
  ctx: z.RefinementCtx,
) {
  if (value.providerType === "doctor" && Array.isArray(value.qualifications)) {
    if (value.qualifications.length === 0) {
      ctx.addIssue({
        code: "custom",
        path: ["qualifications"],
        message: "Add at least one qualification for a doctor profile",
      });
    }
  }
}

export const createProviderSchema = z
  .object({
    ...providerFields,
    image: httpUrl,
    qualifications: providerFields.qualifications.default([]),
    documentUrls: providerFields.documentUrls.default([]),
  })
  .strict()
  .superRefine(refineDoctorFields);

export const updateProviderSchema = z
  .object({
    name: providerFields.name,
    image: providerFields.image,
    bio: providerFields.bio,
    departmentIds: providerFields.departmentIds,
    qualifications: providerFields.qualifications,
    licenseNumber: providerFields.licenseNumber,
    experienceYears: providerFields.experienceYears,
    consultationFee: providerFields.consultationFee,
    location: providerFields.location,
    address: providerFields.address,
    consultationModes: providerFields.consultationModes,
    clinicId: providerFields.clinicId,
    documentUrls: providerFields.documentUrls,
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required to update the provider profile",
  });

export const publicProviderSortSchema = z.enum([
  "relevance",
  "fee_asc",
  "fee_desc",
  "experience",
  "newest",
]);

export const publicProviderListQuerySchema = paginationQuerySchema.extend({
  q: z.string().trim().max(100).optional(),
  department: z.string().trim().max(80).optional(),
  location: z.string().trim().max(100).optional(),
  minFee: z.coerce.number().min(0).max(1_000_000).optional(),
  maxFee: z.coerce.number().min(0).max(1_000_000).optional(),
  sort: publicProviderSortSchema.default("relevance"),
}).refine(
  (value) =>
    value.minFee === undefined ||
    value.maxFee === undefined ||
    value.minFee <= value.maxFee,
  {
    message: "minFee cannot be greater than maxFee",
    path: ["minFee"],
  },
);

export const adminProviderListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(["pending", "approved", "rejected", "suspended", "all"]).default("pending"),
  type: z.enum(["doctor", "clinic", "all"]).default("all"),
  q: z.string().trim().max(100).optional(),
});

export const rejectProviderSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "A rejection reason is required")
      .max(500, "Rejection reason must be at most 500 characters"),
  })
  .strict();

export const providerReviewNoteSchema = z
  .object({
    note: z.string().trim().max(500).optional(),
  })
  .strict();

export type CreateProviderInput = z.infer<typeof createProviderSchema>;
export type UpdateProviderInput = z.infer<typeof updateProviderSchema>;
export type PublicProviderListQuery = z.infer<typeof publicProviderListQuerySchema>;
export type AdminProviderListQuery = z.infer<typeof adminProviderListQuerySchema>;
