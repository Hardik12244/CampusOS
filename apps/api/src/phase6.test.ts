import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";
import { io as createSocketClient, type Socket } from "socket.io-client";

if (!process.env.DATABASE_URL) {
  const rootEnvPath = path.resolve(import.meta.dirname, "../../../.env");
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, quiet: true });
  }
}

process.env.NODE_ENV = "test";
process.env.WEB_URL ??= "http://localhost:3000";
process.env.EMAIL_PROVIDER = "development";
process.env.STORAGE_PROVIDER = "local";

const { createApp } = await import("./app.js");
const { closeSocketServer, initSocketServer } = await import("./realtime/socket.js");
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const {
  AssignmentCategory,
  ConversationType,
  MessageType,
  NotificationType,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = Date.now().toString(36);
const DOMAIN_A = `p6alpha-${RUN_ID}.edu.in`;
const DOMAIN_B = `p6beta-${RUN_ID}.edu.in`;
const PASSWORD = "Phase6Password123";

function extractOtpFromEmail(emailText: string): string {
  const match = emailText.match(/\b(\d{6})\b/);
  if (!match?.[1]) {
    throw new Error(`Could not extract 6-digit OTP from email text: ${emailText}`);
  }
  return match[1];
}

function extractSessionCookie(response: Response): string {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "Expected Set-Cookie header");
  return setCookie.split(";")[0]!;
}

function futureIso(hoursFromNow = 96): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

function makePngBytes(): Uint8Array<ArrayBuffer> {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01,
  ]);
}

function makePdfBytes(): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n",
  );
}

async function waitForSocketEvent<T>(socket: Socket, event: string, timeoutMs = 20000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, listener);
      reject(new Error(`Timed out waiting for socket event "${event}"`));
    }, timeoutMs);

    const listener = (payload: T) => {
      clearTimeout(timer);
      socket.off(event, listener);
      resolve(payload);
    };

    socket.on(event, listener);
  });
}

void describe("CampusOS Phase 6 Messaging, Socket.IO & Notifications", () => {
  let server: http.Server;
  let baseUrl = "";

  let collegeAId = "";
  let collegeBId = "";
  const createdCollegeIds: string[] = [];
  const createdUserIds: string[] = [];
  const createdConversationIds: string[] = [];

  let studentAId = "";
  let studentACookie = "";
  let studentBId = "";
  let studentBCookie = "";
  let peerCId = "";
  let peerCCookie = "";
  let collegeBUserId = "";
  let collegeBCookie = "";

  const openSockets: Socket[] = [];

  async function apiFetch(
    pathname: string,
    options: {
      method?: string;
      cookie?: string;
      body?: unknown;
      formData?: FormData;
    } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "X-CampusOS-Request": "1",
    };
    if (options.cookie) {
      headers.Cookie = options.cookie;
    }

    let body: string | FormData | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    return fetch(`${baseUrl}${pathname}`, {
      method: options.method ?? "GET",
      headers,
      body,
    });
  }

  async function registerAndLogin(params: {
    fullName: string;
    email: string;
    username: string;
  }): Promise<{ userId: string; cookie: string; username: string }> {
    const prisma = getPrismaClient();
    clearCapturedDevEmails();

    const regRes = await apiFetch("/api/auth/register", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(regRes.status, 201);

    const createdUser = await prisma.user.findUnique({ where: { email: params.email } });
    assert.ok(createdUser);
    createdUserIds.push(createdUser.id);

    const email = getCapturedDevEmails()[0];
    assert.ok(email);
    const otp = extractOtpFromEmail(email.text);

    assert.equal(
      (
        await apiFetch("/api/auth/verify-email", {
          method: "POST",
          body: { email: params.email, otp },
        })
      ).status,
      200,
    );

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);

    assert.equal(
      (
        await apiFetch("/api/profiles/me", {
          method: "PATCH",
          cookie,
          body: { fullName: params.fullName, username: params.username },
        })
      ).status,
      200,
    );

    return { userId: createdUser.id, cookie, username: params.username };
  }

  async function connectSocket(cookie?: string): Promise<Socket> {
    const socket = createSocketClient(baseUrl, {
      transports: ["polling", "websocket"],
      extraHeaders: cookie ? { Cookie: cookie } : undefined,
      autoConnect: false,
      reconnection: false,
    });
    openSockets.push(socket);

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Socket connection timeout (hasCookie=${Boolean(cookie)})`)),
        12000,
      );
      socket.once("connect", () => {
        clearTimeout(timer);
        resolve();
      });
      socket.once("connect_error", (err) => {
        clearTimeout(timer);
        reject(new Error(`Socket connect_error (hasCookie=${Boolean(cookie)}): ${err.message}`));
      });
      socket.connect();
    });

    return socket;
  }

  before(async () => {
    const prisma = getPrismaClient();

    const collegeA = await prisma.college.create({
      data: {
        name: `Phase6 Alpha Tech ${RUN_ID}`,
        slug: `p6-alpha-${RUN_ID}`,
        shortName: `P6A-${RUN_ID}`,
        city: "New Delhi",
        state: "Delhi",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN_A, isActive: true }] },
      },
    });
    collegeAId = collegeA.id;
    createdCollegeIds.push(collegeAId);

    const collegeB = await prisma.college.create({
      data: {
        name: `Phase6 Beta Tech ${RUN_ID}`,
        slug: `p6-beta-${RUN_ID}`,
        shortName: `P6B-${RUN_ID}`,
        city: "Noida",
        state: "Uttar Pradesh",
        isActive: true,
        emailDomains: { create: [{ domain: DOMAIN_B, isActive: true }] },
      },
    });
    collegeBId = collegeB.id;
    createdCollegeIds.push(collegeBId);

    const app = createApp();
    server = http.createServer(app);
    initSocketServer(server);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    const a = await registerAndLogin({
      fullName: "Aarav Student",
      email: `aarav.${RUN_ID}@${DOMAIN_A}`,
      username: `p6_a_${RUN_ID}`,
    });
    studentAId = a.userId;
    studentACookie = a.cookie;

    const b = await registerAndLogin({
      fullName: "Bhavna Student",
      email: `bhavna.${RUN_ID}@${DOMAIN_A}`,
      username: `p6_b_${RUN_ID}`,
    });
    studentBId = b.userId;
    studentBCookie = b.cookie;

    const c = await registerAndLogin({
      fullName: "Chirag Outsider",
      email: `chirag.${RUN_ID}@${DOMAIN_A}`,
      username: `p6_c_${RUN_ID}`,
    });
    peerCId = c.userId;
    peerCCookie = c.cookie;

    const bUser = await registerAndLogin({
      fullName: "Riya OtherCollege",
      email: `riya.${RUN_ID}@${DOMAIN_B}`,
      username: `p6_beta_${RUN_ID}`,
    });
    collegeBUserId = bUser.userId;
    collegeBCookie = bUser.cookie;
  });

  after(async () => {
    for (const sock of openSockets) {
      sock.disconnect();
    }

    const prisma = getPrismaClient();
    for (const convId of createdConversationIds) {
      const dir = path.resolve(import.meta.dirname, "../uploads/messages", convId);
      await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }

    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } });
    }

    await closeSocketServer();
    server.closeAllConnections();
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
    await disconnectDatabase();
  });

  void it("deduplicates direct conversations, enforces self/college restrictions, and guards future PRODUCT endpoint", async () => {
    // Public profile exposes userId for initiating Direct messages
    const profRes = await apiFetch(`/api/profiles/p6_b_${RUN_ID}`, {
      cookie: studentACookie,
    });
    assert.equal(profRes.status, 200);
    const profJson = (await profRes.json()) as { profile: { userId: string } };
    assert.equal(profJson.profile.userId, studentBId);

    // Self-messaging forbidden
    assert.equal(
      (
        await apiFetch("/api/messages/conversations/direct", {
          method: "POST",
          cookie: studentACookie,
          body: { recipientUserId: studentAId },
        })
      ).status,
      400,
    );

    // Cross-college messaging blocked
    assert.equal(
      (
        await apiFetch("/api/messages/conversations/direct", {
          method: "POST",
          cookie: studentACookie,
          body: { recipientUserId: collegeBUserId },
        })
      ).status,
      403,
    );

    // Concurrent direct conversation creation returns exact same canonical conversation
    const [res1, res2] = await Promise.all([
      apiFetch("/api/messages/conversations/direct", {
        method: "POST",
        cookie: studentACookie,
        body: { recipientUserId: studentBId },
      }),
      apiFetch("/api/messages/conversations/direct", {
        method: "POST",
        cookie: studentBCookie,
        body: { recipientUserId: studentAId },
      }),
    ]);
    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);

    const json1 = (await res1.json()) as { conversation: { id: string; type: string } };
    const json2 = (await res2.json()) as { conversation: { id: string; type: string } };
    assert.equal(json1.conversation.type, ConversationType.DIRECT);
    assert.equal(json1.conversation.id, json2.conversation.id);
    createdConversationIds.push(json1.conversation.id);

    // Cross-college student cannot access the conversation directly either
    assert.equal(
      (
        await apiFetch(`/api/messages/conversations/${json1.conversation.id}`, {
          cookie: collegeBCookie,
        })
      ).status,
      404,
    );

    // Unimplemented Buy & Sell endpoint returns clean 501 without fake listing models
    assert.equal(
      (
        await apiFetch("/api/messages/conversations/product", {
          method: "POST",
          cookie: studentACookie,
          body: { productListingId: "listing_123" },
        })
      ).status,
      501,
    );
  });

  void it("enforces Socket.IO cookie authentication, delivers real-time messages/attachments, read receipts & email cooldown", async () => {
    const convRes = await apiFetch("/api/messages/conversations/direct", {
      method: "POST",
      cookie: studentACookie,
      body: { recipientUserId: studentBId },
    });
    const { conversation } = (await convRes.json()) as { conversation: { id: string } };
    const convId = conversation.id;

    // 1) Unauthenticated socket connection rejected
    await assert.rejects(() => connectSocket(), /UNAUTHORIZED/);

    // 2) Student B is currently offline -> A sends 2 messages -> 1 email alert due to 15-min cooldown
    clearCapturedDevEmails();
    const m1Res = await apiFetch(`/api/messages/conversations/${convId}/messages`, {
      method: "POST",
      cookie: studentACookie,
      body: { body: "Hey Bhavna, are you free to collaborate?" },
    });
    assert.equal(m1Res.status, 201);

    const m2Res = await apiFetch(`/api/messages/conversations/${convId}/messages`, {
      method: "POST",
      cookie: studentACookie,
      body: { body: "Let me know whenever you see this." },
    });
    assert.equal(m2Res.status, 201);

    // Brief yield for async fire-and-forget email
    await new Promise((r) => setTimeout(r, 80));
    const offlineEmails = getCapturedDevEmails().filter(
      (e) => e.to === `bhavna.${RUN_ID}@${DOMAIN_A}`,
    );
    assert.equal(offlineEmails.length, 1);

    // 3) Connect sockets for Student A, Student B, and Peer C sequentially so Neon pool serializes cleanly
    const sockA = await connectSocket(studentACookie);
    const sockB = await connectSocket(studentBCookie);
    const sockC = await connectSocket(peerCCookie);

    // Peer C cannot join conversation room or read REST thread
    const joinDenied = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
      sockC.emit("conversation:join", { conversationId: convId }, resolve);
    });
    assert.equal(joinDenied.ok, false);
    assert.equal(joinDenied.error, "FORBIDDEN");

    assert.equal(
      (await apiFetch(`/api/messages/conversations/${convId}/messages`, { cookie: peerCCookie }))
        .status,
      404,
    );

    // Join rooms for A & B
    const [joinA, joinB] = await Promise.all([
      new Promise<{ ok: boolean }>((resolve) => {
        sockA.emit("conversation:join", { conversationId: convId }, resolve);
      }),
      new Promise<{ ok: boolean }>((resolve) => {
        sockB.emit("conversation:join", { conversationId: convId }, resolve);
      }),
    ]);
    assert.equal(joinA.ok, true);
    assert.equal(joinB.ok, true);

    // Spoofed attachment rejected
    const badForm = new FormData();
    badForm.append("body", "Bad attachment check");
    badForm.append(
      "attachments",
      new Blob([new TextEncoder().encode("#!/bin/sh\necho bad\n")], { type: "application/x-sh" }),
      "bad.sh",
    );
    assert.equal(
      (
        await apiFetch(`/api/messages/conversations/${convId}/messages`, {
          method: "POST",
          cookie: studentACookie,
          formData: badForm,
        })
      ).status,
      400,
    );

    // Valid image + PDF message broadcasts real-time to sockB
    const incomingPromise = waitForSocketEvent<{
      conversationId: string;
      message: {
        id: string;
        type: string;
        body: string;
        attachments: Array<{ id: string; isImage: boolean; downloadUrl: string }>;
      };
    }>(sockB, "message:new");

    const goodForm = new FormData();
    goodForm.append("body", "Here are the reference notes and screenshot.");
    goodForm.append("attachments", new Blob([makePngBytes()], { type: "image/png" }), "shot.png");
    goodForm.append(
      "attachments",
      new Blob([makePdfBytes()], { type: "application/pdf" }),
      "notes.pdf",
    );

    const [sendAttRes, incoming] = await Promise.all([
      apiFetch(`/api/messages/conversations/${convId}/messages`, {
        method: "POST",
        cookie: studentACookie,
        formData: goodForm,
      }),
      incomingPromise,
    ]);
    assert.equal(sendAttRes.status, 201);
    assert.equal(incoming.conversationId, convId);
    assert.equal(incoming.message.type, MessageType.FILE);
    assert.equal(incoming.message.attachments.length, 2);

    const attId = incoming.message.attachments[0]!.id;
    // Authorized participant downloads cleanly; outsider gets 404
    const dlOk = await apiFetch(`/api/messages/attachments/${attId}`, { cookie: studentBCookie });
    assert.equal(dlOk.status, 200);
    assert.equal(dlOk.headers.get("x-content-type-options"), "nosniff");

    assert.equal(
      (await apiFetch(`/api/messages/attachments/${attId}`, { cookie: peerCCookie })).status,
      404,
    );

    // Read receipt propagation
    const readPromise = waitForSocketEvent<{
      conversationId: string;
      userId: string;
      lastReadMessageId: string | null;
    }>(sockA, "conversation:read");

    const [markReadRes, readEvent] = await Promise.all([
      apiFetch(`/api/messages/conversations/${convId}/read`, {
        method: "POST",
        cookie: studentBCookie,
      }),
      readPromise,
    ]);
    assert.equal(markReadRes.status, 200);
    const readJson = (await markReadRes.json()) as {
      conversation: { unreadCount: number };
      totalUnreadCount: number;
    };
    assert.equal(readJson.conversation.unreadCount, 0);

    assert.equal(readEvent.conversationId, convId);
    assert.equal(readEvent.userId, studentBId);
    assert.equal(readEvent.lastReadMessageId, incoming.message.id);
  });

  void it("auto-creates JOB conversation, posts lifecycle system messages & persists notifications", async () => {
    clearCapturedDevEmails();

    // Create assignment request as A
    const reqRes = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie: studentACookie,
      body: {
        title: `Lab Record & Graphs ${RUN_ID}`,
        description: "Need neat lab diagrams and PDF compilation before Friday.",
        category: AssignmentCategory.PRACTICAL_FILES,
        budgetPaise: 50000,
        deadline: futureIso(96),
      },
    });
    assert.equal(reqRes.status, 201);
    const { request } = (await reqRes.json()) as { request: { id: string } };

    // B submits bid -> A gets BID_RECEIVED notification + email
    const bidRes = await apiFetch(`/api/assignment-requests/${request.id}/bids`, {
      method: "POST",
      cookie: studentBCookie,
      body: {
        proposedPricePaise: 45000,
        message: "Happy to complete the lab record neatly on time.",
      },
    });
    assert.equal(bidRes.status, 201);
    const { bid } = (await bidRes.json()) as { bid: { id: string } };

    await new Promise((r) => setTimeout(r, 80));
    const aNotifsRes = await apiFetch("/api/notifications", { cookie: studentACookie });
    assert.equal(aNotifsRes.status, 200);
    const aNotifsJson = (await aNotifsRes.json()) as {
      notifications: Array<{ id: string; type: string; isRead: boolean }>;
      unreadCount: number;
    };
    assert.ok(aNotifsJson.notifications.some((n) => n.type === NotificationType.BID_RECEIVED));

    // A accepts bid -> JOB conversation + initial SYSTEM message + BID_ACCEPTED notification for B
    const acceptRes = await apiFetch(`/api/bids/${bid.id}/accept`, {
      method: "POST",
      cookie: studentACookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as { agreement: { id: string } };

    const jobChatRes = await apiFetch(`/api/messages/conversations/job/${agreement.id}`, {
      method: "POST",
      cookie: studentBCookie,
    });
    assert.equal(jobChatRes.status, 200);
    const { conversation: jobConv } = (await jobChatRes.json()) as {
      conversation: { id: string; type: string; jobAgreementId: string };
    };
    assert.equal(jobConv.type, ConversationType.JOB);
    assert.equal(jobConv.jobAgreementId, agreement.id);
    createdConversationIds.push(jobConv.id);

    // Outsider Peer C cannot open job conversation
    assert.equal(
      (
        await apiFetch(`/api/messages/conversations/job/${agreement.id}`, {
          method: "POST",
          cookie: peerCCookie,
        })
      ).status,
      404,
    );

    // B starts work & submits deliverable -> SYSTEM messages + notifications
    assert.equal(
      (
        await apiFetch(`/api/jobs/${agreement.id}/start`, {
          method: "POST",
          cookie: studentBCookie,
        })
      ).status,
      200,
    );

    const subForm = new FormData();
    subForm.append("message", "Uploaded the full lab record PDF.");
    subForm.append(
      "attachments",
      new Blob([makePdfBytes()], { type: "application/pdf" }),
      "lab-record.pdf",
    );
    assert.equal(
      (
        await apiFetch(`/api/jobs/${agreement.id}/submissions`, {
          method: "POST",
          cookie: studentBCookie,
          formData: subForm,
        })
      ).status,
      201,
    );

    assert.equal(
      (
        await apiFetch(`/api/jobs/${agreement.id}/confirm-handover`, {
          method: "POST",
          cookie: studentBCookie,
          body: {
            paymentMethod: "CASH",
            note: "Handed over lab record in person",
          },
        })
      ).status,
      200,
    );

    assert.equal(
      (
        await apiFetch(`/api/jobs/${agreement.id}/approve`, {
          method: "POST",
          cookie: studentACookie,
        })
      ).status,
      200,
    );

    await new Promise((r) => setTimeout(r, 80));

    // Verify system messages inside the JOB conversation
    const jobMsgsRes = await apiFetch(`/api/messages/conversations/${jobConv.id}/messages`, {
      cookie: studentACookie,
    });
    assert.equal(jobMsgsRes.status, 200);
    const jobMsgsJson = (await jobMsgsRes.json()) as {
      messages: Array<{ type: string; body: string }>;
    };
    const systemTexts = jobMsgsJson.messages
      .filter((m) => m.type === MessageType.SYSTEM)
      .map((m) => m.body);
    assert.ok(systemTexts.some((t) => t.includes("Proposal accepted")));
    assert.ok(systemTexts.some((t) => t.includes("started working")));
    assert.ok(systemTexts.some((t) => t.includes("deliverable version 1")));
    assert.ok(systemTexts.some((t) => t.includes("Both parties confirmed handover")));

    // Filter conversations by type=JOB and search
    const filteredJobListRes = await apiFetch(
      `/api/messages/conversations?type=JOB&search=${encodeURIComponent(RUN_ID)}`,
      { cookie: studentACookie },
    );
    assert.equal(filteredJobListRes.status, 200);
    const filteredJobList = (await filteredJobListRes.json()) as {
      conversations: Array<{ id: string }>;
    };
    assert.ok(filteredJobList.conversations.some((c) => c.id === jobConv.id));

    // Notification ownership & mark-all-read checks for Student B
    const bNotifsRes = await apiFetch("/api/notifications?unreadOnly=true", {
      cookie: studentBCookie,
    });
    assert.equal(bNotifsRes.status, 200);
    const bNotifsJson = (await bNotifsRes.json()) as {
      notifications: Array<{ id: string; type: string }>;
      unreadCount: number;
    };
    assert.ok(bNotifsJson.unreadCount >= 2);
    assert.ok(bNotifsJson.notifications.some((n) => n.type === NotificationType.BID_ACCEPTED));
    assert.ok(bNotifsJson.notifications.some((n) => n.type === NotificationType.JOB_COMPLETED));

    const firstBNotifId = bNotifsJson.notifications[0]!.id;
    // Another user cannot mark B's notification read
    assert.equal(
      (
        await apiFetch(`/api/notifications/${firstBNotifId}/read`, {
          method: "PATCH",
          cookie: peerCCookie,
        })
      ).status,
      404,
    );

    // Mark single notification read
    assert.equal(
      (
        await apiFetch(`/api/notifications/${firstBNotifId}/read`, {
          method: "PATCH",
          cookie: studentBCookie,
        })
      ).status,
      200,
    );

    // Mark all read -> unreadCount becomes 0
    const markAllRes = await apiFetch("/api/notifications/read-all", {
      method: "POST",
      cookie: studentBCookie,
    });
    assert.equal(markAllRes.status, 200);
    const markAllJson = (await markAllRes.json()) as { unreadCount: number };
    assert.equal(markAllJson.unreadCount, 0);

    // Also clean up peerCId unused variable lint check
    assert.ok(peerCId.length > 0);
  });
});
