import {
  PlanBillingKind,
  PlanPaymentStatus,
  PlanRoleScope,
  PlanSubscriptionStatus,
  type Prisma,
  getPrismaClient,
} from "@campus-os/database";
import { AppError } from "../../middleware/errorHandler.js";
import type {
  AdminUpdateMonetisationConfigInput,
  AdminUpdatePlanInput,
  SubscribePlanInput,
  ToggleRenewalInput,
} from "./monetisation.schemas.js";

type DbClient = Prisma.TransactionClient | ReturnType<typeof getPrismaClient>;

const PLAN_SELECT = {
  id: true,
  code: true,
  name: true,
  description: true,
  roleScope: true,
  billingKind: true,
  pricePaise: true,
  durationDays: true,
  isDefined: true,
  isAvailableForPurchase: true,
  isActive: true,
  features: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PlanDefinitionSelect;

export async function ensureMonetisationSeeded(db: DbClient) {
  let config = await db.monetisationConfig.findUnique({
    where: { id: "default" },
  });

  if (!config) {
    config = await db.monetisationConfig.create({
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

  const count = await db.planDefinition.count();
  if (count < 4) {
    const defaults = [
      {
        id: "client_free",
        code: "CLIENT_FREE_LAUNCH",
        name: "Client Free Launch Plan",
        description:
          "Post assignment requests at zero cost during initial launch with full marketplace features.",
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
          "Future pay-per-request platform fee charged per new assignment request — never per bid or message.",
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
          "Submit unlimited bids during initial campus launch and keep 100% of your direct UPI or cash payments.",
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

    for (const plan of defaults) {
      await db.planDefinition.upsert({
        where: { id: plan.id },
        update: {},
        create: plan,
      });
    }
  }

  return config;
}

export async function provisionDefaultLaunchPlansForUser(db: DbClient, userId: string) {
  await ensureMonetisationSeeded(db);

  const existing = await db.userPlanSubscription.findMany({
    where: { userId },
    select: { id: true, roleScope: true, status: true },
  });

  if (!existing.some((s) => s.roleScope === PlanRoleScope.CLIENT)) {
    await db.userPlanSubscription.create({
      data: {
        userId,
        planId: "client_free",
        roleScope: PlanRoleScope.CLIENT,
        status: PlanSubscriptionStatus.ACTIVE,
        paymentStatus: PlanPaymentStatus.NOT_REQUIRED,
        renewalEnabled: false,
      },
    });
    await db.userPlanHistory.create({
      data: {
        userId,
        planId: "client_free",
        roleScope: PlanRoleScope.CLIENT,
        eventType: "LAUNCH_FREE_ASSIGNED",
        priceSnapshotPaise: 0,
        notes: "Initial Free Launch Client Plan assigned automatically",
      },
    });
  }

  if (!existing.some((s) => s.roleScope === PlanRoleScope.MAKER)) {
    await db.userPlanSubscription.create({
      data: {
        userId,
        planId: "maker_free",
        roleScope: PlanRoleScope.MAKER,
        status: PlanSubscriptionStatus.ACTIVE,
        paymentStatus: PlanPaymentStatus.NOT_REQUIRED,
        renewalEnabled: false,
      },
    });
    await db.userPlanHistory.create({
      data: {
        userId,
        planId: "maker_free",
        roleScope: PlanRoleScope.MAKER,
        eventType: "LAUNCH_FREE_ASSIGNED",
        priceSnapshotPaise: 0,
        notes: "Initial Free Launch Maker Plan assigned automatically",
      },
    });
  }
}

export async function getMonetisationOverview() {
  const prisma = getPrismaClient();
  const config = await ensureMonetisationSeeded(prisma);

  const plans = await prisma.planDefinition.findMany({
    orderBy: [{ roleScope: "asc" }, { billingKind: "asc" }],
    select: PLAN_SELECT,
  });

  return {
    config: {
      launchModeEnabled: config.launchModeEnabled,
      freeLaunchActive: !config.launchModeEnabled,
      clientRequestFeePaise: config.clientRequestFeePaise,
      makerWeeklyPricePaise: config.makerWeeklyPricePaise,
      notes: config.notes,
      updatedAt: config.updatedAt,
    },
    plans,
  };
}

export async function getMyMonetisationState(userId: string) {
  const prisma = getPrismaClient();
  const config = await ensureMonetisationSeeded(prisma);
  await provisionDefaultLaunchPlansForUser(prisma, userId);

  const now = new Date();
  const [subscriptions, plans, history] = await Promise.all([
    prisma.userPlanSubscription.findMany({
      where: { userId },
      orderBy: [{ createdAt: "desc" }],
      include: {
        plan: { select: PLAN_SELECT },
      },
    }),
    prisma.planDefinition.findMany({
      orderBy: [{ roleScope: "asc" }, { billingKind: "asc" }],
      select: PLAN_SELECT,
    }),
    prisma.userPlanHistory.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        plan: {
          select: { id: true, code: true, name: true, roleScope: true, billingKind: true },
        },
      },
    }),
  ]);

  const activeClientSubscription =
    subscriptions.find(
      (s) =>
        s.roleScope === PlanRoleScope.CLIENT &&
        s.status === PlanSubscriptionStatus.ACTIVE &&
        (!s.expiresAt || s.expiresAt > now),
    ) ?? null;

  const activeMakerSubscription =
    subscriptions.find(
      (s) =>
        s.roleScope === PlanRoleScope.MAKER &&
        s.status === PlanSubscriptionStatus.ACTIVE &&
        (!s.expiresAt || s.expiresAt > now),
    ) ?? null;

  const freeLaunchActive = !config.launchModeEnabled;

  return {
    config: {
      launchModeEnabled: config.launchModeEnabled,
      freeLaunchActive,
      clientRequestFeePaise: config.clientRequestFeePaise,
      makerWeeklyPricePaise: config.makerWeeklyPricePaise,
      notes: config.notes,
    },
    entitlements: {
      freeLaunchActive,
      canPostAssignment: freeLaunchActive || Boolean(activeClientSubscription),
      effectiveRequestFeePaise: freeLaunchActive ? 0 : (config.clientRequestFeePaise ?? 0),
      canSubmitBid:
        freeLaunchActive ||
        Boolean(
          activeMakerSubscription &&
          activeMakerSubscription.plan.billingKind === PlanBillingKind.WEEKLY_SUBSCRIPTION &&
          activeMakerSubscription.paymentStatus === PlanPaymentStatus.PAID,
        ),
      unlimitedBids: freeLaunchActive || Boolean(activeMakerSubscription),
    },
    activeClientSubscription,
    activeMakerSubscription,
    subscriptions,
    plans,
    history,
  };
}

export async function assertCanPostAssignment(db: DbClient, userId: string) {
  const config = await ensureMonetisationSeeded(db);
  if (!config.launchModeEnabled) {
    return {
      allowed: true,
      launchFreeActive: true,
      feePaise: 0,
    };
  }

  // When launchModeEnabled is turned ON in the future, paid request collection is required
  // unless the user holds a paid client subscription or payment integration is active.
  const activePaidClientSub = await db.userPlanSubscription.findFirst({
    where: {
      userId,
      roleScope: PlanRoleScope.CLIENT,
      status: PlanSubscriptionStatus.ACTIVE,
      paymentStatus: PlanPaymentStatus.PAID,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    },
    select: { id: true },
  });

  if (
    !activePaidClientSub &&
    config.clientRequestFeePaise !== null &&
    config.clientRequestFeePaise > 0
  ) {
    throw new AppError(
      402,
      "CLIENT_PLAN_PAYMENT_REQUIRED",
      `Monetisation is active: posting a new assignment requires the ₹${(config.clientRequestFeePaise / 100).toFixed(0)} per-request fee, which is not yet connected to a live checkout provider.`,
    );
  }

  return {
    allowed: true,
    launchFreeActive: false,
    feePaise: config.clientRequestFeePaise ?? 0,
  };
}

export async function assertCanSubmitBid(db: DbClient, userId: string) {
  const config = await ensureMonetisationSeeded(db);
  if (!config.launchModeEnabled) {
    return {
      allowed: true,
      launchFreeActive: true,
      unlimitedBids: true,
    };
  }

  const now = new Date();
  const activePaidMakerMembership = await db.userPlanSubscription.findFirst({
    where: {
      userId,
      roleScope: PlanRoleScope.MAKER,
      status: PlanSubscriptionStatus.ACTIVE,
      paymentStatus: PlanPaymentStatus.PAID,
      plan: { billingKind: PlanBillingKind.WEEKLY_SUBSCRIPTION },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: { id: true, expiresAt: true },
  });

  if (!activePaidMakerMembership) {
    throw new AppError(
      402,
      "MAKER_MEMBERSHIP_REQUIRED",
      "An active paid Maker Weekly Membership is required to submit bids when monetisation is enabled.",
    );
  }

  return {
    allowed: true,
    launchFreeActive: false,
    unlimitedBids: true,
  };
}

export async function attemptPlanPurchaseOrUpgrade(userId: string, input: SubscribePlanInput) {
  const prisma = getPrismaClient();
  const config = await ensureMonetisationSeeded(prisma);

  const plan = await prisma.planDefinition.findUnique({
    where: { id: input.planId },
    select: PLAN_SELECT,
  });

  if (!plan) {
    throw new AppError(404, "PLAN_NOT_FOUND", "Plan definition not found");
  }

  if (!config.launchModeEnabled) {
    throw new AppError(
      403,
      "MONETISATION_DISABLED",
      "CampusOS is currently in Free Launch mode. Paid plans and upgrades are disabled because all client and maker features are already free.",
    );
  }

  if (!plan.isAvailableForPurchase || !plan.isActive || plan.pricePaise === null) {
    throw new AppError(
      409,
      "PLAN_NOT_AVAILABLE",
      "This plan is not currently priced or available for purchase.",
    );
  }

  // Never allow fake or simulated plan payments in CampusOS
  throw new AppError(
    501,
    "PAID_CHECKOUT_UNAVAILABLE",
    `No live payment gateway is enabled for paid plan upgrades (${plan.name} for user ${userId}). Keep Free Launch active until payment integration is approved.`,
  );
}

export async function toggleSubscriptionRenewal(userId: string, input: ToggleRenewalInput) {
  const prisma = getPrismaClient();
  const sub = await prisma.userPlanSubscription.findFirst({
    where: { id: input.subscriptionId, userId },
    include: { plan: { select: { billingKind: true } } },
  });

  if (!sub) {
    throw new AppError(404, "SUBSCRIPTION_NOT_FOUND", "Subscription record not found");
  }

  if (sub.plan.billingKind === PlanBillingKind.FREE) {
    throw new AppError(
      400,
      "FREE_PLAN_NO_RENEWAL",
      "Free launch plans do not renew or bill automatically.",
    );
  }

  return prisma.userPlanSubscription.update({
    where: { id: sub.id },
    data: { renewalEnabled: input.renewalEnabled },
    include: { plan: { select: PLAN_SELECT } },
  });
}

export async function getAdminMonetisationDashboard() {
  const prisma = getPrismaClient();
  const config = await ensureMonetisationSeeded(prisma);

  const [plans, activeSubscriptionsCount, recentSubscriptions, totalUsers] = await Promise.all([
    prisma.planDefinition.findMany({
      orderBy: [{ roleScope: "asc" }, { billingKind: "asc" }],
      select: PLAN_SELECT,
    }),
    prisma.userPlanSubscription.groupBy({
      by: ["planId", "status"],
      _count: { id: true },
    }),
    prisma.userPlanSubscription.findMany({
      orderBy: { updatedAt: "desc" },
      take: 30,
      include: {
        user: {
          select: {
            id: true,
            email: true,
            profile: { select: { fullName: true, username: true } },
          },
        },
        plan: { select: { id: true, code: true, name: true, roleScope: true, billingKind: true } },
      },
    }),
    prisma.user.count({ where: { accountStatus: "ACTIVE" } }),
  ]);

  return {
    config,
    plans,
    totalActiveUsers: totalUsers,
    subscriptionSummary: activeSubscriptionsCount.map((item) => ({
      planId: item.planId,
      status: item.status,
      count: item._count.id,
    })),
    recentSubscriptions,
  };
}

export async function updateAdminMonetisationConfig(params: {
  adminUserId: string;
  input: AdminUpdateMonetisationConfigInput;
  ipAddress?: string;
}) {
  const prisma = getPrismaClient();
  await ensureMonetisationSeeded(prisma);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.monetisationConfig.findUniqueOrThrow({ where: { id: "default" } });

    const nextLaunchMode =
      params.input.launchModeEnabled !== undefined
        ? params.input.launchModeEnabled
        : existing.launchModeEnabled;
    const nextRequestFee =
      params.input.clientRequestFeePaise !== undefined
        ? params.input.clientRequestFeePaise
        : existing.clientRequestFeePaise;
    const nextWeeklyPrice =
      params.input.makerWeeklyPricePaise !== undefined
        ? params.input.makerWeeklyPricePaise
        : existing.makerWeeklyPricePaise;

    if (nextLaunchMode && nextRequestFee === null) {
      throw new AppError(
        400,
        "CLIENT_REQUEST_FEE_REQUIRED",
        "Set a Client per-request fee (in paise) before enabling paid monetisation.",
      );
    }

    if (nextLaunchMode && nextWeeklyPrice === null) {
      throw new AppError(
        400,
        "MAKER_WEEKLY_PRICE_REQUIRED",
        "Set a Maker Weekly Membership price (in paise) before enabling paid monetisation.",
      );
    }

    const updated = await tx.monetisationConfig.update({
      where: { id: "default" },
      data: {
        launchModeEnabled: nextLaunchMode,
        clientRequestFeePaise: nextRequestFee,
        makerWeeklyPricePaise: nextWeeklyPrice,
        ...(params.input.notes !== undefined ? { notes: params.input.notes } : {}),
        updatedById: params.adminUserId,
      },
    });

    await tx.planDefinition.update({
      where: { id: "client_per_request" },
      data: {
        pricePaise: nextRequestFee,
        isAvailableForPurchase: nextLaunchMode && nextRequestFee !== null,
        isActive: nextLaunchMode && nextRequestFee !== null,
      },
    });

    await tx.planDefinition.update({
      where: { id: "maker_weekly" },
      data: {
        pricePaise: nextWeeklyPrice,
        isAvailableForPurchase: nextLaunchMode && nextWeeklyPrice !== null,
        isActive: nextLaunchMode && nextWeeklyPrice !== null,
      },
    });

    await tx.adminAuditLog.create({
      data: {
        adminUserId: params.adminUserId,
        action: "MONETISATION_CONFIG_UPDATED",
        targetType: "MONETISATION_CONFIG",
        targetId: "default",
        summary: `Updated monetisation config (paidMode=${updated.launchModeEnabled}, clientFee=${updated.clientRequestFeePaise ?? "UNSET"}, makerWeekly=${updated.makerWeeklyPricePaise ?? "UNSET"})`,
        metadata: {
          previous: {
            launchModeEnabled: existing.launchModeEnabled,
            clientRequestFeePaise: existing.clientRequestFeePaise,
            makerWeeklyPricePaise: existing.makerWeeklyPricePaise,
          },
          next: {
            launchModeEnabled: updated.launchModeEnabled,
            clientRequestFeePaise: updated.clientRequestFeePaise,
            makerWeeklyPricePaise: updated.makerWeeklyPricePaise,
          },
        },
        ipAddress: params.ipAddress,
      },
    });

    return updated;
  });
}

export async function updateAdminPlanDefinition(params: {
  adminUserId: string;
  planId: string;
  input: AdminUpdatePlanInput;
  ipAddress?: string;
}) {
  const prisma = getPrismaClient();
  const config = await ensureMonetisationSeeded(prisma);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.planDefinition.findUnique({
      where: { id: params.planId },
    });

    if (!existing) {
      throw new AppError(404, "PLAN_NOT_FOUND", "Plan definition not found");
    }

    if (
      !config.launchModeEnabled &&
      (params.input.isAvailableForPurchase === true ||
        (existing.billingKind !== PlanBillingKind.FREE && params.input.isActive === true))
    ) {
      throw new AppError(
        409,
        "LAUNCH_FREE_MODE_ACTIVE",
        "Cannot mark paid plans active or purchasable while Free Launch mode is enabled.",
      );
    }

    const updated = await tx.planDefinition.update({
      where: { id: existing.id },
      data: {
        ...(params.input.pricePaise !== undefined ? { pricePaise: params.input.pricePaise } : {}),
        ...(params.input.isAvailableForPurchase !== undefined
          ? { isAvailableForPurchase: params.input.isAvailableForPurchase }
          : {}),
        ...(params.input.isActive !== undefined ? { isActive: params.input.isActive } : {}),
        ...(params.input.description !== undefined
          ? { description: params.input.description }
          : {}),
      },
      select: PLAN_SELECT,
    });

    await tx.adminAuditLog.create({
      data: {
        adminUserId: params.adminUserId,
        action: "PLAN_DEFINITION_UPDATED",
        targetType: "PLAN_DEFINITION",
        targetId: updated.id,
        summary: `Updated plan ${updated.code}`,
        metadata: {
          pricePaise: updated.pricePaise,
          isAvailableForPurchase: updated.isAvailableForPurchase,
          isActive: updated.isActive,
        },
        ipAddress: params.ipAddress,
      },
    });

    return updated;
  });
}
