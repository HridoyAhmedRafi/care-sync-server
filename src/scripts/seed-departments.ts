import { ObjectId } from "mongodb";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { departmentsCollection } from "../modules/department/department.model.js";
import type { DepartmentDocument } from "../modules/department/department.interface.js";

const DEFAULT_DEPARTMENTS: Array<{
  name: string;
  slug: string;
  icon: string;
  description: string;
}> = [
  {
    name: "Cardiology",
    slug: "cardiology",
    icon: "heart-pulse",
    description:
      "Heart health consultations, blood pressure management, ECG review and ongoing cardiac care.",
  },
  {
    name: "Neurology",
    slug: "neurology",
    icon: "brain",
    description:
      "Evaluation and follow-up for headaches, migraine, seizures, movement disorders and nerve conditions.",
  },
  {
    name: "Pediatrics",
    slug: "pediatrics",
    icon: "baby",
    description:
      "Child health checkups, growth monitoring, vaccinations, fever care and parent guidance.",
  },
  {
    name: "Dermatology",
    slug: "dermatology",
    icon: "sparkles",
    description:
      "Care for skin, hair and nail conditions including acne, eczema, rashes and pigmentation concerns.",
  },
  {
    name: "Orthopedics",
    slug: "orthopedics",
    icon: "bone",
    description:
      "Bone, joint and muscle care for fractures, back pain, sports injuries and rehabilitation.",
  },
  {
    name: "General Medicine",
    slug: "general-medicine",
    icon: "stethoscope",
    description:
      "Primary care for everyday illness, chronic disease follow-up, health screenings and preventive advice.",
  },
];

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

async function seedDepartments(): Promise<void> {
  await connectDatabase();
  try {
    const collection = departmentsCollection();
    let created = 0;
    let existing = 0;

    for (const department of DEFAULT_DEPARTMENTS) {
      const now = new Date();
      const result = await collection.updateOne(
        { slug: department.slug },
        {
          $setOnInsert: {
            _id: new ObjectId(),
            name: department.name,
            nameKey: normalizeNameKey(department.name),
            slug: department.slug,
            description: department.description,
            icon: department.icon,
            isActive: true,
            createdAt: now,
            updatedAt: now,
          } satisfies DepartmentDocument,
        },
        { upsert: true },
      );

      if (result.upsertedCount > 0) {
        created += 1;
      } else {
        existing += 1;
      }
    }

    console.log(
      `Departments seeded: ${created} created, ${existing} already present.`,
    );
  } finally {
    await disconnectDatabase();
  }
}

seedDepartments().catch((error) => {
  console.error("Failed to seed departments:", error);
  process.exit(1);
});
