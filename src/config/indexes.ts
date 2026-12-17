import { appointmentsCollection } from "../modules/appointment/appointment.model.js";
import { departmentsCollection } from "../modules/department/department.model.js";
import { providersCollection } from "../modules/provider/provider.model.js";
import { slotsCollection } from "../modules/slot/slot.model.js";

/**
 * Creates catalog indexes required for uniqueness, ownership lookups and the
 * public discovery filter/sort/pagination paths. Safe to run on every startup.
 */
export async function ensureIndexes(): Promise<void> {
  await departmentsCollection().createIndexes([
    { key: { slug: 1 }, name: "uniq_department_slug", unique: true },
    { key: { nameKey: 1 }, name: "uniq_department_name_key", unique: true },
    { key: { isActive: 1 }, name: "department_is_active" },
  ]);

  await providersCollection().createIndexes([
    { key: { slug: 1 }, name: "uniq_provider_slug", unique: true },
    { key: { ownerId: 1 }, name: "provider_owner", unique: true },
    {
      key: { providerType: 1, verificationStatus: 1, isActive: 1 },
      name: "provider_public_status",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        departmentIds: 1,
      },
      name: "provider_discovery_department",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        location: 1,
      },
      name: "provider_discovery_location",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        consultationFee: 1,
      },
      name: "provider_discovery_fee",
    },
    {
      key: {
        providerType: 1,
        verificationStatus: 1,
        isActive: 1,
        experienceYears: -1,
      },
      name: "provider_discovery_experience",
    },
    {
      key: { providerType: 1, verificationStatus: 1, isActive: 1, createdAt: -1 },
      name: "provider_discovery_newest",
    },
    {
      key: { verificationStatus: 1, updatedAt: -1 },
      name: "provider_admin_queue",
    },
    { key: { clinicId: 1 }, name: "provider_clinic_affiliation" },
  ]);

  await slotsCollection().createIndexes([
    {
      key: { providerId: 1, date: 1, startMinutes: 1 },
      name: "uniq_slot_provider_date_start",
      unique: true,
    },
    {
      key: { providerId: 1, status: 1, startAt: 1 },
      name: "slot_provider_status_time",
    },
    {
      key: { providerId: 1, date: 1, status: 1 },
      name: "slot_provider_date_status",
    },
    { key: { ownerId: 1, startAt: 1 }, name: "slot_owner_time" },
  ]);

  await appointmentsCollection().createIndexes([
    { key: { code: 1 }, name: "uniq_appointment_code", unique: true },
    {
      key: { patientId: 1, startAt: -1 },
      name: "appointment_patient_time",
    },
    {
      key: { providerId: 1, startAt: 1 },
      name: "appointment_provider_time",
    },
    {
      key: { providerId: 1, status: 1, startAt: 1 },
      name: "appointment_provider_status_time",
    },
    { key: { slotId: 1 }, name: "appointment_slot" },
    { key: { status: 1, startAt: 1 }, name: "appointment_status_time" },
  ]);
}
