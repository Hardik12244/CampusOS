import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { PlatformRole } from "./generated/prisma/client.js";
import { SEED_COLLEGES, type SeedCollegeRecord } from "./data/colleges.js";
import { disconnectDatabase, getPrismaClient } from "./index.js";

const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
if (process.env.NODE_ENV !== "production" && fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, quiet: true });
}

function parseConfiguredDomainsMap(): Map<string, string[]> {
  const domainsBySlug = new Map<string, string[]>();

  // Backwards-compatible BPIT override (comma-separated)
  const bpitDomains = (process.env.SEED_BPIT_EMAIL_DOMAINS ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  if (bpitDomains.length > 0) {
    domainsBySlug.set("bpit", bpitDomains);
  }

  // Optional JSON map for any college slug: e.g. {"dtu":["dtu.ac.in"]}
  const rawMap = process.env.SEED_COLLEGE_EMAIL_DOMAINS?.trim();
  if (rawMap) {
    const parsed = JSON.parse(rawMap) as Record<string, string | string[]>;
    for (const [slug, value] of Object.entries(parsed)) {
      const normalizedSlug = slug.trim().toLowerCase();
      const list = (Array.isArray(value) ? value : value.split(","))
        .map((domain) => domain.trim().toLowerCase())
        .filter(Boolean);
      if (normalizedSlug && list.length > 0) {
        const existing = domainsBySlug.get(normalizedSlug) ?? [];
        domainsBySlug.set(normalizedSlug, [...new Set([...existing, ...list])]);
      }
    }
  }

  return domainsBySlug;
}

export async function seedColleges(colleges: readonly SeedCollegeRecord[] = SEED_COLLEGES) {
  const prisma = getPrismaClient();
  const configuredDomainsBySlug = parseConfiguredDomainsMap();

  const seenSlugs = new Set<string>();
  let seededCount = 0;
  let configuredDomainsCount = 0;

  for (const entry of colleges) {
    const slug = entry.slug.trim().toLowerCase();
    if (!slug || seenSlugs.has(slug)) {
      continue;
    }
    seenSlugs.add(slug);

    const college = await prisma.college.upsert({
      where: { slug },
      update: {
        name: entry.name.trim(),
        shortName: entry.shortName.trim(),
        university: entry.university.trim(),
        city: entry.city.trim(),
        state: entry.state.trim(),
        description: entry.description.trim(),
        isActive: entry.isActive ?? true,
      },
      create: {
        slug,
        name: entry.name.trim(),
        shortName: entry.shortName.trim(),
        university: entry.university.trim(),
        city: entry.city.trim(),
        state: entry.state.trim(),
        description: entry.description.trim(),
        isActive: entry.isActive ?? true,
      },
    });

    seededCount += 1;

    // Official institutional email domains are never invented or hardcoded.
    // Operators can supply confirmed domains via SEED_BPIT_EMAIL_DOMAINS or SEED_COLLEGE_EMAIL_DOMAINS.
    const configuredDomains = configuredDomainsBySlug.get(slug) ?? [];
    for (const domain of configuredDomains) {
      await prisma.collegeEmailDomain.upsert({
        where: { domain },
        update: { collegeId: college.id, isActive: true },
        create: { collegeId: college.id, domain, isActive: true },
      });
      configuredDomainsCount += 1;
    }
  }

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  if (adminEmail) {
    const existingAdminCandidate = await prisma.user.findUnique({
      where: { email: adminEmail },
      select: { id: true },
    });
    if (existingAdminCandidate) {
      await prisma.user.update({
        where: { id: existingAdminCandidate.id },
        data: { platformRole: PlatformRole.PLATFORM_ADMIN },
      });
      console.info(`Promoted ${adminEmail} to PLATFORM_ADMIN.`);
    } else {
      console.info(
        `SEED_ADMIN_EMAIL (${adminEmail}) not registered yet; skipping admin promotion.`,
      );
    }
  }

  console.info(
    `Seeded ${seededCount} colleges (${SEED_COLLEGES.length} configured in dataset). Configured email domains: ${configuredDomainsCount}`,
  );
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isDirectExecution) {
  seedColleges()
    .catch((error: unknown) => {
      console.error("Failed to seed database:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await disconnectDatabase();
    });
}
