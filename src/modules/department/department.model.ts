import type { Collection } from "mongodb";
import { getDatabase } from "../../config/database.js";
import {
  DEPARTMENT_COLLECTION,
  type DepartmentDocument,
} from "./department.interface.js";

export function departmentsCollection(): Collection<DepartmentDocument> {
  return getDatabase().collection<DepartmentDocument>(DEPARTMENT_COLLECTION);
}
