import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import {
  PlanBillingKind,
  PlanPaymentStatus,
  PlanRoleScope,
  PlanSubscriptionStatus,
  PlatformRole,
} from "./generated/prisma/client.js";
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

  await seedMonetisationDefaults();
}

export async function seedMonetisationDefaults() {
  const prisma = getPrismaClient();

  const existingConfig = await prisma.monetisationConfig.findUnique({
    where: { id: "default" },
  });

  if (!existingConfig) {
    await prisma.monetisationConfig.create({
      data: {
        id: "default",
        launchModeEnabled: false,
        clientRequestFeePaise: null,
        makerWeeklyPricePaise: null,
        notes:
          "Initial free launch: all client requests and maker bids are free without restrictions.",
      },
    });
  }

  const config =
    existingConfig ??
    (await prisma.monetisationConfig.findUniqueOrThrow({ where: { id: "default" } }));

  const plans = [
    {
      id: "client_free",
      code: "CLIENT_FREE_LAUNCH",
      name: "Client Free Launch Plan",
      description:
        "Post unlimited assignment requests during initial campus launch with full marketplace access.",
      roleScope: PlanRoleScope.CLIENT,
      billingKind: PlanBillingKind.FREE,
      pricePaise: 0,
      durationDays: null,
      isDefined: true,
      isAvailableForPurchase: false,
      isActive: true,
      features: [
        "Post assignment requests at ₹0 during launch",
        "Compare maker bids and academic profiles",
        "Mutual agreement & in-person handover tracking",
        "Direct UPI or cash settlement — zero platform commission",
      ],
    },
    {
      id: "client_per_request",
      code: "CLIENT_PAY_PER_REQUEST",
      name: "Client Future Request Pass",
      description:
        "Future pay-per-request platform fee charged only when posting a new assignment request — never per bid or message.",
      roleScope: PlanRoleScope.CLIENT,
      billingKind: PlanBillingKind.PER_REQUEST,
      pricePaise: config.clientRequestFeePaise,
      durationDays: null,
      isDefined: true,
      isAvailableForPurchase: config.launchModeEnabled && config.clientRequestFeePaise !== null,
      isActive: config.launchModeEnabled && config.clientRequestFeePaise !== null,
      features: [
        "Pay-per-request pricing to be finalized (currently ₹0 during Free Launch)",
        "No charges per bid received or direct messages",
        "Disabled while CampusOS Free Launch is active",
      ],
    },
    {
      id: "maker_free",
      code: "MAKER_FREE_LAUNCH",
      name: "Maker Free Launch Plan",
      description:
        "Submit unlimited bids and receive direct UPI/cash payments from clients during initial launch.",
      roleScope: PlanRoleScope.MAKER,
      billingKind: PlanBillingKind.FREE,
      pricePaise: 0,
      durationDays: null,
      isDefined: true,
      isAvailableForPurchase: false,
      isActive: true,
      features: [
        "Unlimited bids on open assignment requests during launch",
        "Zero commission on direct UPI or cash handovers",
        "Verified job history and two-sided student reviews",
      ],
    },
    {
      id: "maker_weekly",
      code: "MAKER_WEEKLY_PASS",
      name: "Maker Weekly Membership",
      description:
        "Future 7-day unlimited bidding membership with tracked start date, expiry date, and optional renewal.",
      roleScope: PlanRoleScope.MAKER,
      billingKind: PlanBillingKind.WEEKLY_SUBSCRIPTION,
      pricePaise: config.makerWeeklyPricePaise,
      durationDays: 7,
      isDefined: true,
      isAvailableForPurchase: config.launchModeEnabled && config.makerWeeklyPricePaise !== null,
      isActive: config.launchModeEnabled && config.makerWeeklyPricePaise !== null,
      features: [
        "Unlimited bids during active 7-day membership period",
        "Clear start and expiry dates with optional renewal",
        "Final weekly price not yet set — disabled at launch",
      ],
    },
  ];

  for (const plan of plans) {
    await prisma.planDefinition.upsert({
      where: { id: plan.id },
      update: {
        code: plan.code,
        name: plan.name,
        description: plan.description,
        roleScope: plan.roleScope,
        billingKind: plan.billingKind,
        pricePaise: plan.pricePaise,
        durationDays: plan.durationDays,
        isDefined: plan.isDefined,
        isAvailableForPurchase: plan.isAvailableForPurchase,
        isActive: plan.isActive,
        features: plan.features,
      },
      create: plan,
    });
  }

  // Ensure all existing users without active subscriptions receive Free Launch entitlements
  const users = await prisma.user.findMany({
    select: {
      id: true,
      planSubscriptions: {
        select: { roleScope: true, status: true },
      },
    },
  });

  for (const user of users) {
    const hasClientSub = user.planSubscriptions.some((s) => s.roleScope === PlanRoleScope.CLIENT);
    const hasMakerSub = user.planSubscriptions.some((s) => s.roleScope === PlanRoleScope.MAKER);

    if (!hasClientSub) {
      await prisma.userPlanSubscription.create({
        data: {
          userId: user.id,
          planId: "client_free",
          roleScope: PlanRoleScope.CLIENT,
          status: PlanSubscriptionStatus.ACTIVE,
          paymentStatus: PlanPaymentStatus.NOT_REQUIRED,
          renewalEnabled: false,
        },
      });
      await prisma.userPlanHistory.create({
        data: {
          userId: user.id,
          planId: "client_free",
          roleScope: PlanRoleScope.CLIENT,
          eventType: "LAUNCH_FREE_ASSIGNED",
          priceSnapshotPaise: 0,
          notes: "Default Free Launch Client Plan provisioned",
        },
      });
    }

    if (!hasMakerSub) {
      await prisma.userPlanSubscription.create({
        data: {
          userId: user.id,
          planId: "maker_free",
          roleScope: PlanRoleScope.MAKER,
          status: PlanSubscriptionStatus.ACTIVE,
          paymentStatus: PlanPaymentStatus.NOT_REQUIRED,
          renewalEnabled: false,
        },
      });
      await prisma.userPlanHistory.create({
        data: {
          userId: user.id,
          planId: "maker_free",
          roleScope: PlanRoleScope.MAKER,
          eventType: "LAUNCH_FREE_ASSIGNED",
          priceSnapshotPaise: 0,
          notes: "Default Free Launch Maker Plan provisioned",
        },
      });
    }
  }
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
