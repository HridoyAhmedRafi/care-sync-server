import { ObjectId, type Filter } from "mongodb";
import { ApiError } from "../../utils/ApiError.js";
import {
  buildPaginationMeta,
  escapeRegex,
  type PaginationMeta,
} from "../../utils/pagination.js";
import { isObjectIdString, toObjectId } from "../../utils/objectId.js";
import { appointmentsCollection } from "../appointment/appointment.model.js";
import type { AppointmentDocument } from "../appointment/appointment.interface.js";
import { providersCollection } from "../provider/provider.model.js";
import { getOwnEligibleProvider } from "../slot/slot.service.js";
import { usersCollection } from "../user/user.service.js";
import type { UserDocument } from "../user/user.interface.js";
import { prescriptionsCollection } from "./prescription.model.js";
import {
  PRESCRIPTION_ELIGIBLE_STATUSES,
  type PrescriptionAppointmentSummaryDTO,
  type PrescriptionDocument,
  type PrescriptionDTO,
  type PrescriptionPatientSummaryDTO,
} from "./prescription.interface.js";
import type {
  CreatePrescriptionInput,
  OperatorPrescriptionListQuery,
  PatientPrescriptionListQuery,
} from "./prescription.validation.js";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

interface PrescriptionLookupMaps {
  appointments: Map<string, AppointmentDocument>;
  patients: Map<string, UserDocument>;
}

async function buildLookupMaps(
  docs: PrescriptionDocument[],
): Promise<PrescriptionLookupMaps> {
  const appointmentIds = Array.from(
    new Map(docs.map((doc) => [doc.appointmentId.toHexString(), doc.appointmentId])).values(),
  );
  const patientIds = Array.from(
    new Map(docs.map((doc) => [doc.patientId.toHexString(), doc.patientId])).values(),
  );

  const [appointments, patients] = await Promise.all([
    appointmentIds.length > 0
      ? appointmentsCollection()
          .find({ _id: { $in: appointmentIds } })
          .toArray()
      : Promise.resolve([] as AppointmentDocument[]),
    patientIds.length > 0
      ? usersCollection().find({ _id: { $in: patientIds } }).toArray()
      : Promise.resolve([] as UserDocument[]),
  ]);

  const appointmentMap = new Map<string, AppointmentDocument>();
  for (const appointment of appointments) {
    appointmentMap.set(appointment._id.toHexString(), appointment);
  }
  const patientMap = new Map<string, UserDocument>();
  for (const patient of patients) {
    const id =
      typeof patient._id === "string" ? patient._id : patient._id.toHexString();
    patientMap.set(id, patient);
  }
  return { appointments: appointmentMap, patients: patientMap };
}

function toPatientSummary(user: UserDocument | undefined): PrescriptionPatientSummaryDTO | null {
  if (!user) return null;
  const id = typeof user._id === "string" ? user._id : user._id.toHexString();
  return {
    id,
    name: user.name,
    email: user.email,
    phone: user.phone ?? null,
    bio: user.bio ?? null,
  };
}

function toAppointmentSummary(
  appointment: AppointmentDocument | undefined,
): PrescriptionAppointmentSummaryDTO | null {
  if (!appointment) return null;
  return {
    id: appointment._id.toHexString(),
    code: appointment.code,
    date: appointment.date,
    startTime: appointment.startTime,
    endTime: appointment.endTime,
    mode: appointment.mode,
    status: appointment.status,
    providerName: appointment.providerName,
    clinicName: appointment.clinicName ?? null,
  };
}

function toPrescriptionDTO(
  doc: PrescriptionDocument,
  maps: PrescriptionLookupMaps,
): PrescriptionDTO {
  const patient = toPatientSummary(maps.patients.get(doc.patientId.toHexString()));
  return {
    id: doc._id.toHexString(),
    appointmentId: doc.appointmentId.toHexString(),
    appointmentCode: doc.appointmentCode,
    doctorId: doc.doctorId.toHexString(),
    doctorName: doc.doctorName,
    patientId: doc.patientId.toHexString(),
    clinicId: doc.clinicId ? doc.clinicId.toHexString() : null,
    diagnosis: doc.diagnosis,
    consultationNotes: doc.consultationNotes ?? "",
    medicines: doc.medicines,
    advice: doc.advice ?? "",
    followUpDate: doc.followUpDate ?? null,
    issuedAt: doc.issuedAt.toISOString(),
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
    appointment: toAppointmentSummary(maps.appointments.get(doc.appointmentId.toHexString())),
    patient,
  };
}

async function mapPrescriptions(docs: PrescriptionDocument[]): Promise<PrescriptionDTO[]> {
  const maps = await buildLookupMaps(docs);
  return docs.map((doc) => toPrescriptionDTO(doc, maps));
}

export async function createPrescription(
  ownerId: ObjectId,
  operatorId: ObjectId,
  appointmentIdInput: string,
  input: CreatePrescriptionInput,
): Promise<PrescriptionDTO> {
  const provider = await getOwnEligibleProvider(ownerId);
  const appointmentObjectId = toObjectId(appointmentIdInput, "Appointment not found.");
  const appointment = await appointmentsCollection().findOne({
    _id: appointmentObjectId,
    providerId: provider._id,
  });
  if (!appointment) {
    throw new ApiError(404, "Appointment not found.");
  }
  if (
    !(PRESCRIPTION_ELIGIBLE_STATUSES as readonly string[]).includes(appointment.status)
  ) {
    throw new ApiError(
      409,
      "Prescriptions can only be issued for in-progress or completed appointments.",
    );
  }

  const existing = await prescriptionsCollection().findOne({
    appointmentId: appointment._id,
  });
  if (existing) {
    throw new ApiError(409, "A prescription has already been issued for this appointment.");
  }

  const now = new Date();
  const doc: PrescriptionDocument = {
    _id: new ObjectId(),
    appointmentId: appointment._id,
    appointmentCode: appointment.code,
    doctorId: provider._id,
    doctorName: appointment.providerName || provider.name,
    providerOwnerId: ownerId,
    patientId: appointment.patientId,
    clinicId: appointment.clinicId ?? null,
    diagnosis: input.diagnosis,
    consultationNotes: input.consultationNotes ?? "",
    medicines: input.medicines.map((medicine) => ({
      name: medicine.name,
      dosage: medicine.dosage,
      frequency: medicine.frequency,
      duration: medicine.duration,
      instructions: medicine.instructions ?? "",
    })),
    advice: input.advice ?? "",
    followUpDate: input.followUpDate?.trim() ? input.followUpDate.trim() : null,
    issuedBy: operatorId,
    issuedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await prescriptionsCollection().insertOne(doc);
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ApiError(409, "A prescription has already been issued for this appointment.");
    }
    throw error;
  }

  const [dto] = await mapPrescriptions([doc]);
  if (!dto) {
    throw new ApiError(500, "Unable to load the issued prescription.");
  }
  return dto;
}

export async function listPatientPrescriptions(
  patientId: ObjectId,
  query: PatientPrescriptionListQuery,
): Promise<{ prescriptions: PrescriptionDTO[]; pagination: PaginationMeta }> {
  const filter: Filter<PrescriptionDocument> = { patientId };
  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    prescriptionsCollection().countDocuments(filter),
    prescriptionsCollection()
      .find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);
  return {
    prescriptions: await mapPrescriptions(docs),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

export async function listOperatorPrescriptions(
  ownerId: ObjectId,
  query: OperatorPrescriptionListQuery,
): Promise<{ prescriptions: PrescriptionDTO[]; pagination: PaginationMeta }> {
  const provider = await getOwnEligibleProvider(ownerId);
  const filter: Filter<PrescriptionDocument> = { doctorId: provider._id };

  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q.trim()), "i");
    const patients = await usersCollection()
      .find({ name: pattern }, { projection: { _id: 1 } })
      .toArray();
    const patientIds = patients
      .map((user) =>
        typeof user._id === "string"
          ? isObjectIdString(user._id)
            ? new ObjectId(user._id)
            : null
          : user._id,
      )
      .filter((id): id is ObjectId => Boolean(id));
    filter.$or = [
      { appointmentCode: pattern },
      { diagnosis: pattern },
      ...(patientIds.length > 0 ? [{ patientId: { $in: patientIds } }] : []),
    ];
  }

  const skip = (query.page - 1) * query.pageSize;
  const [total, docs] = await Promise.all([
    prescriptionsCollection().countDocuments(filter),
    prescriptionsCollection()
      .find(filter)
      .sort({ issuedAt: -1, _id: 1 })
      .skip(skip)
      .limit(query.pageSize)
      .toArray(),
  ]);
  return {
    prescriptions: await mapPrescriptions(docs),
    pagination: buildPaginationMeta(total, query.page, query.pageSize),
  };
}

async function findPrescriptionForActor(
  actor: { id: string; role: "user" | "operator" },
  prescriptionIdInput: string,
): Promise<PrescriptionDocument> {
  const prescriptionId = toObjectId(prescriptionIdInput, "Prescription not found.");
  const actorId = toObjectId(actor.id, "Account not found.");

  if (actor.role === "user") {
    const doc = await prescriptionsCollection().findOne({
      _id: prescriptionId,
      patientId: actorId,
    });
    if (!doc) {
      throw new ApiError(404, "Prescription not found.");
    }
    return doc;
  }

  const provider = await providersCollection().findOne({ ownerId: actorId });
  if (!provider) {
    throw new ApiError(404, "Prescription not found.");
  }
  const doc = await prescriptionsCollection().findOne({
    _id: prescriptionId,
    doctorId: provider._id,
  });
  if (!doc) {
    throw new ApiError(404, "Prescription not found.");
  }
  return doc;
}

export async function getPrescriptionForActor(
  actor: { id: string; role: "user" | "operator" },
  prescriptionIdInput: string,
): Promise<PrescriptionDTO> {
  const doc = await findPrescriptionForActor(actor, prescriptionIdInput);
  const [dto] = await mapPrescriptions([doc]);
  if (!dto) {
    throw new ApiError(404, "Prescription not found.");
  }
  return dto;
}

export async function getPrescriptionPrintHtml(
  actor: { id: string; role: "user" | "operator" },
  prescriptionIdInput: string,
): Promise<{ filename: string; html: string }> {
  const doc = await findPrescriptionForActor(actor, prescriptionIdInput);
  const [maps, patient] = await Promise.all([
    buildLookupMaps([doc]),
    usersCollection().findOne({ _id: doc.patientId }),
  ]);
  const appointment = maps.appointments.get(doc.appointmentId.toHexString());
  const patientName = patient?.name ?? "CareSync Patient";
  const patientEmail = patient?.email ?? "";

  const medicineRows = doc.medicines
    .map(
      (medicine, index) => `
        <tr>
          <td>${index + 1}</td>
          <td><strong>${escapeHtml(medicine.name)}</strong>${
            medicine.instructions
              ? `<div class="note">${escapeHtml(medicine.instructions)}</div>`
              : ""
          }</td>
          <td>${escapeHtml(medicine.dosage)}</td>
          <td>${escapeHtml(medicine.frequency)}</td>
          <td>${escapeHtml(medicine.duration)}</td>
        </tr>`,
    )
    .join("");

  const appointmentLine = appointment
    ? `${escapeHtml(appointment.date)} · ${escapeHtml(appointment.startTime)}–${escapeHtml(appointment.endTime)} (${escapeHtml(appointment.mode)})`
    : "—";

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>CareSync Prescription ${escapeHtml(doc.appointmentCode)}</title>
<style>
  body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 32px; background: #ffffff; }
  .sheet { max-width: 800px; margin: 0 auto; border: 1px solid #cbd5e1; border-radius: 14px; padding: 32px; }
  h1 { color: #0f766e; margin: 0 0 4px; font-size: 22px; }
  h2 { font-size: 14px; text-transform: uppercase; letter-spacing: 0.06em; color: #64748b; margin: 26px 0 8px; }
  .muted { color: #64748b; font-size: 13px; }
  .meta { width: 100%; border-collapse: collapse; margin-top: 16px; }
  .meta td { padding: 8px 0; border-bottom: 1px solid #e2e8f0; font-size: 14px; vertical-align: top; }
  .meta td:first-child { color: #64748b; width: 30%; }
  .meta td:last-child { font-weight: 600; }
  table.meds { width: 100%; border-collapse: collapse; margin-top: 8px; }
  table.meds th { text-align: left; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; padding: 8px 6px; border-bottom: 1px solid #cbd5e1; }
  table.meds td { padding: 10px 6px; border-bottom: 1px solid #e2e8f0; font-size: 13px; vertical-align: top; }
  .note { color: #64748b; font-size: 12px; margin-top: 2px; }
  .block { border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; font-size: 14px; line-height: 1.55; white-space: pre-wrap; }
  .footer { margin-top: 28px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 14px; }
  @media print { body { margin: 0; } .sheet { border: 0; padding: 16px; max-width: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <h1>CareSync Digital Prescription</h1>
    <p class="muted">Issued by ${escapeHtml(doc.doctorName)} · ${escapeHtml(doc.issuedAt.toISOString())}</p>
    <table class="meta">
      <tr><td>Appointment reference</td><td>${escapeHtml(doc.appointmentCode)}</td></tr>
      <tr><td>Appointment</td><td>${appointmentLine}</td></tr>
      <tr><td>Patient</td><td>${escapeHtml(patientName)}${patientEmail ? ` (${escapeHtml(patientEmail)})` : ""}</td></tr>
      <tr><td>Doctor / Provider</td><td>${escapeHtml(doc.doctorName)}</td></tr>
      <tr><td>Issued at</td><td>${escapeHtml(doc.issuedAt.toISOString())}</td></tr>
    </table>

    <h2>Diagnosis</h2>
    <div class="block">${escapeHtml(doc.diagnosis)}</div>

    ${
      doc.consultationNotes
        ? `<h2>Consultation notes</h2><div class="block">${escapeHtml(doc.consultationNotes)}</div>`
        : ""
    }

    <h2>Medicines</h2>
    <table class="meds">
      <thead><tr><th>#</th><th>Medicine</th><th>Dosage</th><th>Frequency</th><th>Duration</th></tr></thead>
      <tbody>${medicineRows}</tbody>
    </table>

    ${
      doc.advice
        ? `<h2>Advice</h2><div class="block">${escapeHtml(doc.advice)}</div>`
        : ""
    }

    ${
      doc.followUpDate
        ? `<h2>Follow-up date</h2><div class="block">${escapeHtml(doc.followUpDate)}</div>`
        : ""
    }

    <p class="footer">This digital prescription was issued through CareSync for the appointment referenced above. Follow the prescribed dosage and contact your provider if symptoms worsen.</p>
  </div>
</body>
</html>`;

  return {
    filename: `CareSync-Prescription-${doc.appointmentCode}.html`,
    html,
  };
}
