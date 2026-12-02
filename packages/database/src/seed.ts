import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { disconnectDatabase, getPrismaClient } from "./index.js";

const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
if (process.env.NODE_ENV !== "production" && fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, quiet: true });
}

async function seed(): Promise<void> {
  const prisma = getPrismaClient();

  const bpit = await prisma.college.upsert({
    where: { slug: "bpit" },
    update: {
      name: "Bhagwan Parshuram Institute of Technology",
      shortName: "BPIT",
      city: "New Delhi",
      state: "Delhi",
      description:
        "Bhagwan Parshuram Institute of Technology (GGSIPU) student community on CampusOS.",
      isActive: true,
    },
    create: {
      name: "Bhagwan Parshuram Institute of Technology",
      slug: "bpit",
      shortName: "BPIT",
      city: "New Delhi",
      state: "Delhi",
      description:
        "Bhagwan Parshuram Institute of Technology (GGSIPU) student community on CampusOS.",
      isActive: true,
    },
  });

  // Official institutional email domains are never invented or hardcoded.
  // Operators can supply confirmed domains via SEED_BPIT_EMAIL_DOMAINS (comma-separated).
  const configuredDomains = (process.env.SEED_BPIT_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);

  for (const domain of configuredDomains) {
    await prisma.collegeEmailDomain.upsert({
      where: { domain },
      update: { collegeId: bpit.id, isActive: true },
      create: { collegeId: bpit.id, domain, isActive: true },
    });
  }

  console.info(
    `Seeded college: ${bpit.name} (${bpit.slug}). Configured email domains: ${configuredDomains.length}`,
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Failed to seed database:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
