import { z } from "zod";
import { DEPARTMENT_ICONS } from "./department.interface.js";

export const departmentSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(2, "Slug must be at least 2 characters")
  .max(60, "Slug must be at most 60 characters")
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug may contain lowercase letters, numbers and single hyphens only",
  );

const departmentFields = {
  name: z
    .string()
    .trim()
    .min(2, "Department name must be at least 2 characters")
    .max(80, "Department name must be at most 80 characters"),
  slug: departmentSlugSchema,
  description: z
    .string()
    .trim()
    .max(600, "Description must be at most 600 characters"),
  icon: z.enum(DEPARTMENT_ICONS),
  isActive: z.boolean(),
};

export const createDepartmentSchema = z
  .object({
    ...departmentFields,
    slug: departmentFields.slug.optional(),
    description: departmentFields.description.default(""),
    icon: departmentFields.icon.default("stethoscope"),
    isActive: departmentFields.isActive.default(true),
  })
  .strict();

export const updateDepartmentSchema = z
  .object(departmentFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required to update a department",
  });

export const listAdminDepartmentsQuerySchema = z.object({
  status: z.enum(["active", "inactive", "all"]).default("all"),
});

export type CreateDepartmentInput = z.infer<typeof createDepartmentSchema>;
export type UpdateDepartmentInput = z.infer<typeof updateDepartmentSchema>;
