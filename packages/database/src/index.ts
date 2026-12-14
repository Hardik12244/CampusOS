import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client.js";

const globalForPrisma = globalThis as typeof globalThis & {
  __campusOsPrisma?: PrismaClient;
  __campusOsPool?: Pool;
};

function createDatabaseClients(): { pool: Pool; client: PrismaClient } {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set");
  }

  const pool = new Pool({
    connectionString,
    // Keep headroom for parallel Prisma sub-queries without exceeding Neon pooler budgets,
    // and avoid dropping warm TLS + channel-binding connections every 10s between page loads.
    max: 15,
    idleTimeoutMillis: 120_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
    transactionOptions: {
      maxWait: 10_000,
      timeout: 20_000,
    },
  });

  return { pool, client };
}

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.__campusOsPrisma || !globalForPrisma.__campusOsPool) {
    const { pool, client } = createDatabaseClients();
    globalForPrisma.__campusOsPool = pool;
    globalForPrisma.__campusOsPrisma = client;
  }

  return globalForPrisma.__campusOsPrisma;
}

export async function checkDatabaseConnection(): Promise<void> {
  const client = getPrismaClient();
  await client.$queryRaw`SELECT 1`;
}

export async function disconnectDatabase(): Promise<void> {
  if (globalForPrisma.__campusOsPrisma) {
    await globalForPrisma.__campusOsPrisma.$disconnect();
    globalForPrisma.__campusOsPrisma = undefined;
  }

  if (globalForPrisma.__campusOsPool) {
    await globalForPrisma.__campusOsPool.end();
    globalForPrisma.__campusOsPool = undefined;
  }
}

export {
  AccountStatus,
  AmendmentStatus,
  AssignmentCategory,
  AssignmentRequestStatus,
  BidStatus,
  CancellationRequestStatus,
  CollegeMembershipReportStatus,
  CollegeMembershipSource,
  CollegeMembershipStatus,
  CollegeRole,
  CollegeVerificationStatus,
  ConversationType,
  DirectPaymentMethod,
  DisputeReasonCategory,
  DisputeResolutionDecision,
  DisputeStatus,
  HandoverParticipantRole,
  JobActivityType,
  JobAgreementStatus,
  JobStatus,
  MessageType,
  ModerationReportTargetType,
  NotificationType,
  PlanBillingKind,
  PlanPaymentStatus,
  PlanRoleScope,
  PlanSubscriptionStatus,
  PlatformRole,
  Prisma,
  UpiVisibility,
} from "./generated/prisma/client.js";
export type {
  AdminAuditLog,
  AssignmentAttachment,
  AssignmentBudgetHistory,
  AssignmentRequest,
  Bid,
  College,
  CollegeEmailDomain,
  CollegeMembership,
  CollegeMembershipReport,
  Conversation,
  ConversationParticipant,
  Dispute,
  DisputeEvidenceAttachment,
  EmailVerificationToken,
  JobActivity,
  JobAgreement,
  JobAgreementAmendment,
  JobCancellationRequest,
  JobHandoverConfirmation,
  JobReview,
  JobSubmission,
  JobSubmissionAttachment,
  Message,
  MessageAttachment,
  ModerationReport,
  MonetisationConfig,
  Notification,
  PasswordResetToken,
  PlanDefinition,
  PrismaClient,
  Profile,
  Session,
  User,
  UserBlock,
  UserNoShowRecord,
  UserPlanHistory,
  UserPlanSubscription,
  UserWarning,
} from "./generated/prisma/client.js";
