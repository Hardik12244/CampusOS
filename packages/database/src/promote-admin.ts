import fs from "node:fs";
import path from "node:path";
import dotenv from "dotenv";
import { PlatformRole, disconnectDatabase, getPrismaClient } from "./index.js";

const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
if (process.env.NODE_ENV !== "production" && fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath, quiet: true });
}

async function run(): Promise<void> {
  const emailArg = process.argv.find((arg) => arg.includes("@")) ?? process.env.SEED_ADMIN_EMAIL;
  const email = emailArg?.trim().toLowerCase();

  if (!email) {
    throw new Error("Usage: tsx src/promote-admin.ts <user-email>");
  }

  const prisma = getPrismaClient();
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, emailVerifiedAt: true, platformRole: true },
  });

  if (!user) {
    throw new Error(`No user registered with email: ${email}`);
  }

  if (!user.emailVerifiedAt) {
    throw new Error(`User ${email} has not verified their email yet`);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { platformRole: PlatformRole.PLATFORM_ADMIN },
  });

  console.info(`Successfully promoted ${user.email} (${user.id}) to PLATFORM_ADMIN.`);
}

run()
  .catch((error: unknown) => {
    console.error("Admin promotion failed:", error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
