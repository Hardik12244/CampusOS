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

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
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
  JobActivityType,
  JobAgreementStatus,
  JobStatus,
  MessageType,
  NotificationType,
  PaymentStatus,
  PlatformRole,
  Prisma,
  RefundStatus,
  SplitOrderStatus,
  VendorAccountType,
  VendorStatus,
} from "./generated/prisma/client.js";
export type {
  AssignmentAttachment,
  AssignmentBudgetHistory,
  AssignmentRequest,
  Bid,
  CashfreeWebhookEvent,
  College,
  CollegeEmailDomain,
  CollegeMembership,
  CollegeMembershipReport,
  Conversation,
  ConversationParticipant,
  EmailVerificationToken,
  JobActivity,
  JobAgreement,
  JobCancellationRequest,
  JobPaymentOrder,
  JobRefund,
  JobReview,
  JobSplitSettlement,
  JobSubmission,
  JobSubmissionAttachment,
  MakerPayoutAccount,
  Message,
  MessageAttachment,
  Notification,
  PasswordResetToken,
  PrismaClient,
  Profile,
  Session,
  User,
} from "./generated/prisma/client.js";
