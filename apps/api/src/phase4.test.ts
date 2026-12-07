import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import dotenv from "dotenv";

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
const { clearCapturedDevEmails, getCapturedDevEmails } =
  await import("./services/email/devEmail.adapter.js");
const {
  AssignmentCategory,
  AssignmentRequestStatus,
  BidStatus,
  JobAgreementStatus,
  NotificationType,
  disconnectDatabase,
  getPrismaClient,
} = await import("@campus-os/database");

const RUN_ID = Date.now().toString(36);
const DOMAIN_A = `p4alpha-${RUN_ID}.edu.in`;
const DOMAIN_B = `p4beta-${RUN_ID}.edu.in`;
const PASSWORD = "Phase4Password123";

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

function futureIso(hoursFromNow = 72): string {
  return new Date(Date.now() + hoursFromNow * 60 * 60 * 1000).toISOString();
}

void describe("CampusOS Phase 4 Bidding, Provider Selection & Job Agreements", () => {
  let server: http.Server;
  let baseUrl = "";

  let collegeAId = "";
  let collegeBId = "";
  const createdCollegeIds: string[] = [];
  const createdUserIds: string[] = [];

  let requesterCookie = "";
  let provider1UserId = "";
  let provider1Cookie = "";
  let provider2UserId = "";
  let provider2Cookie = "";
  let provider3Cookie = "";
  let peerCookie = "";
  let collegeBStudentCookie = "";

  async function apiFetch(
    pathname: string,
    options: {
      method?: string;
      cookie?: string;
      body?: unknown;
    } = {},
  ): Promise<Response> {
    const headers: Record<string, string> = {
      "X-CampusOS-Request": "1",
    };
    if (options.cookie) {
      headers.Cookie = options.cookie;
    }

    let body: string | undefined;
    if (options.body !== undefined) {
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
    branch?: string;
    graduationYear?: number;
  }): Promise<{ userId: string; cookie: string }> {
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

    const verifyRes = await apiFetch("/api/auth/verify-email", {
      method: "POST",
      body: { email: params.email, otp },
    });
    assert.equal(verifyRes.status, 200);

    const loginRes = await apiFetch("/api/auth/login", {
      method: "POST",
      body: { email: params.email, password: PASSWORD },
    });
    assert.equal(loginRes.status, 200);
    const cookie = extractSessionCookie(loginRes);

    const patchRes = await apiFetch("/api/profiles/me", {
      method: "PATCH",
      cookie,
      body: {
        fullName: params.fullName,
        username: params.username,
        ...(params.branch ? { branch: params.branch } : {}),
        ...(params.graduationYear ? { graduationYear: params.graduationYear } : {}),
      },
    });
    assert.equal(patchRes.status, 200);

    return { userId: createdUser.id, cookie };
  }

  async function createOpenRequest(cookie: string, titleSuffix: string, budgetPaise = 50000) {
    const res = await apiFetch("/api/assignment-requests", {
      method: "POST",
      cookie,
      body: {
        title: `Need engineering lab formatting ${titleSuffix}`,
        description:
          "Looking for clean technical formatting, neat diagrams, and structured summary notes for lab evaluation.",
        category: AssignmentCategory.PRACTICAL_FILES,
        budgetPaise,
        isBudgetFlexible: true,
        deadline: futureIso(96),
      },
    });
    assert.equal(res.status, 201);
    const json = (await res.json()) as {
      request: { id: string; budgetPaise: number; deadline: string; status: string };
    };
    return json.request;
  }

  before(async () => {
    const prisma = getPrismaClient();

    const collegeA = await prisma.college.create({
      data: {
        name: `Phase4 Alpha Tech ${RUN_ID}`,
        slug: `p4-alpha-${RUN_ID}`,
        shortName: `P4A-${RUN_ID}`,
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
        name: `Phase4 Beta Tech ${RUN_ID}`,
        slug: `p4-beta-${RUN_ID}`,
        shortName: `P4B-${RUN_ID}`,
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
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;

    requesterCookie = (
      await registerAndLogin({
        fullName: "Kabir Requester",
        email: `req.${RUN_ID}@${DOMAIN_A}`,
        username: `p4_req_${RUN_ID}`,
        branch: "CSE",
        graduationYear: 2027,
      })
    ).cookie;

    const p1 = await registerAndLogin({
      fullName: "Ananya Provider One",
      email: `prov1.${RUN_ID}@${DOMAIN_A}`,
      username: `p4_p1_${RUN_ID}`,
      branch: "IT",
      graduationYear: 2026,
    });
    provider1UserId = p1.userId;
    provider1Cookie = p1.cookie;

    const p2 = await registerAndLogin({
      fullName: "Vikram Provider Two",
      email: `prov2.${RUN_ID}@${DOMAIN_A}`,
      username: `p4_p2_${RUN_ID}`,
      branch: "ECE",
      graduationYear: 2028,
    });
    provider2UserId = p2.userId;
    provider2Cookie = p2.cookie;

    provider3Cookie = (
      await registerAndLogin({
        fullName: "Meera Provider Three",
        email: `prov3.${RUN_ID}@${DOMAIN_A}`,
        username: `p4_p3_${RUN_ID}`,
      })
    ).cookie;

    peerCookie = (
      await registerAndLogin({
        fullName: "Siddharth Bystander",
        email: `peer.${RUN_ID}@${DOMAIN_A}`,
        username: `p4_peer_${RUN_ID}`,
      })
    ).cookie;

    collegeBStudentCookie = (
      await registerAndLogin({
        fullName: "Riya Beta College",
        email: `betastudent.${RUN_ID}@${DOMAIN_B}`,
        username: `p4_beta_${RUN_ID}`,
      })
    ).cookie;
  });

  after(async () => {
    const prisma = getPrismaClient();
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } });
    }
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
    await disconnectDatabase();
  });

  void it("enforces bid creation validation, duplicate protection, own-request block, status guards, and college isolation", async () => {
    const reqOpen = await createOpenRequest(requesterCookie, "bid-validation");

    // Unauthenticated bid rejected
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
          method: "POST",
          body: {
            proposedPricePaise: 40000,
            message: "I can complete this assignment cleanly by tomorrow.",
          },
        })
      ).status,
      401,
    );

    // Requester bidding on own request rejected
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
          method: "POST",
          cookie: requesterCookie,
          body: {
            proposedPricePaise: 40000,
            message: "Trying to bid on my own assignment request.",
          },
        })
      ).status,
      403,
    );

    // Invalid price, whitespace message, missing fields, strict field injection
    for (const invalidBody of [
      { proposedPricePaise: 0, message: "Valid message longer than ten chars" },
      { proposedPricePaise: -500, message: "Valid message longer than ten chars" },
      { proposedPricePaise: 1000.5, message: "Valid message longer than ten chars" },
      { proposedPricePaise: 30000, message: "            " },
      { proposedPricePaise: 30000, message: "short" },
      { proposedPricePaise: 30000 },
      {
        proposedPricePaise: 30000,
        message: "Valid message longer than ten chars",
        status: "ACCEPTED",
      },
    ]) {
      assert.equal(
        (
          await apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
            method: "POST",
            cookie: provider1Cookie,
            body: invalidBody,
          })
        ).status,
        400,
      );
    }

    // Cross-college student cannot bid on College A request
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
          method: "POST",
          cookie: collegeBStudentCookie,
          body: {
            proposedPricePaise: 45000,
            message: "Trying to bid from another college campus.",
          },
        })
      ).status,
      404,
    );

    // Concurrent double submission from same provider: strictly 1 succeeds (201), 1 rejected (409)
    const [raceA, raceB] = await Promise.all([
      apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
        method: "POST",
        cookie: provider1Cookie,
        body: {
          proposedPricePaise: 42000,
          message: "I have complete practical file templates and neat handwriting.",
        },
      }),
      apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
        method: "POST",
        cookie: provider1Cookie,
        body: {
          proposedPricePaise: 41000,
          message: "Duplicate concurrent proposal attempt from same provider.",
        },
      }),
    ]);

    const raceStatuses = [raceA.status, raceB.status].sort((a, b) => a - b);
    assert.deepEqual(raceStatuses, [201, 409]);

    // Subsequent duplicate bid attempt also returns 409
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqOpen.id}/bids`, {
          method: "POST",
          cookie: provider1Cookie,
          body: {
            proposedPricePaise: 39000,
            message: "Attempting to create a second active bid sequentially.",
          },
        })
      ).status,
      409,
    );

    // Closed request blocks new bids
    const reqClosed = await createOpenRequest(requesterCookie, "closed-guard");
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqClosed.id}`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { status: AssignmentRequestStatus.CLOSED },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqClosed.id}/bids`, {
          method: "POST",
          cookie: provider1Cookie,
          body: {
            proposedPricePaise: 40000,
            message: "Trying to bid on a closed request.",
          },
        })
      ).status,
      409,
    );
  });

  void it("supports bid editing, withdrawal history, re-bidding after withdrawal, and private bid visibility", async () => {
    const reqItem = await createOpenRequest(requesterCookie, "edit-withdraw");

    // Provider 1 submits bid
    const createRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: {
        proposedPricePaise: 48000,
        message: "Initial bid proposal explaining why I am a great fit.",
      },
    });
    assert.equal(createRes.status, 201);
    const { bid: initialBid } = (await createRes.json()) as {
      bid: { id: string; status: string; proposedPricePaise: number };
    };
    assert.equal(initialBid.status, BidStatus.PENDING);

    // Other students cannot edit or withdraw Provider 1's bid
    assert.equal(
      (
        await apiFetch(`/api/bids/${initialBid.id}`, {
          method: "PATCH",
          cookie: provider2Cookie,
          body: { proposedPricePaise: 10000 },
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${initialBid.id}/withdraw`, {
          method: "POST",
          cookie: requesterCookie,
        })
      ).status,
      403,
    );

    // Provider 1 edits their pending bid
    const editRes = await apiFetch(`/api/bids/${initialBid.id}`, {
      method: "PATCH",
      cookie: provider1Cookie,
      body: {
        proposedPricePaise: 44000,
        message: "Updated proposal price and added clear turnaround details.",
      },
    });
    assert.equal(editRes.status, 200);
    const { bid: editedBid } = (await editRes.json()) as {
      bid: { proposedPricePaise: number; message: string };
    };
    assert.equal(editedBid.proposedPricePaise, 44000);

    // Visibility: Only requester can view full proposal list; peer and provider2 get 403; College B gets 404
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, { cookie: requesterCookie }))
        .status,
      200,
    );
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, { cookie: peerCookie }))
        .status,
      403,
    );
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, { cookie: provider2Cookie }))
        .status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
          cookie: collegeBStudentCookie,
        })
      ).status,
      404,
    );

    // Provider 1 withdraws their pending bid -> preserved in DB, excluded from active list
    const withdrawRes = await apiFetch(`/api/bids/${initialBid.id}/withdraw`, {
      method: "POST",
      cookie: provider1Cookie,
    });
    assert.equal(withdrawRes.status, 200);
    const { bid: withdrawnBid } = (await withdrawRes.json()) as {
      bid: { status: string; withdrawnAt: string | null };
    };
    assert.equal(withdrawnBid.status, BidStatus.WITHDRAWN);
    assert.ok(withdrawnBid.withdrawnAt);

    // Withdrawn bid cannot be edited or accepted
    assert.equal(
      (
        await apiFetch(`/api/bids/${initialBid.id}`, {
          method: "PATCH",
          cookie: provider1Cookie,
          body: { proposedPricePaise: 30000 },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${initialBid.id}/accept`, {
          method: "POST",
          cookie: requesterCookie,
        })
      ).status,
      409,
    );

    // Requester's default proposal list shows 0 active proposals & withdrawnCount=1
    const listAfterWithdraw = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      cookie: requesterCookie,
    });
    const listJson = (await listAfterWithdraw.json()) as {
      bids: unknown[];
      summary: { withdrawnCount: number; activeProposalCount: number };
    };
    assert.equal(listJson.bids.length, 0);
    assert.equal(listJson.summary.withdrawnCount, 1);
    assert.equal(listJson.summary.activeProposalCount, 0);

    // Withdrawn student can submit a fresh bid while keeping historical WITHDRAWN record
    const rebidRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: {
        proposedPricePaise: 46000,
        message: "Submitting a fresh revised proposal after confirming my schedule.",
      },
    });
    assert.equal(rebidRes.status, 201);

    // Provider can view their submitted bids via GET /api/bids/me
    const myBidsRes = await apiFetch("/api/bids/me", { cookie: provider1Cookie });
    assert.equal(myBidsRes.status, 200);
    const myBidsJson = (await myBidsRes.json()) as { bids: Array<{ id: string }> };
    assert.ok(myBidsJson.bids.length >= 2);
  });

  void it("executes single-bid acceptance atomically, creates JobAgreement, locks request, and protects agreement privacy", async () => {
    const reqItem = await createOpenRequest(requesterCookie, "accept-flow", 60000);

    // Provider 1 withdraws (remains WITHDRAWN after another bid is accepted)
    const wRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: { proposedPricePaise: 55000, message: "Proposal I will withdraw before award." },
    });
    const { bid: withdrawnBid } = (await wRes.json()) as { bid: { id: string } };
    assert.equal(
      (
        await apiFetch(`/api/bids/${withdrawnBid.id}/withdraw`, {
          method: "POST",
          cookie: provider1Cookie,
        })
      ).status,
      200,
    );

    // Provider 2 submits bid (rejected explicitly by requester)
    const p2Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider2Cookie,
      body: { proposedPricePaise: 70000, message: "Higher price proposal for this request." },
    });
    const { bid: bid2 } = (await p2Res.json()) as { bid: { id: string } };

    // Provider 3 submits bid (another pending bid auto-rejected on award)
    const p3Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider3Cookie,
      body: { proposedPricePaise: 58000, message: "Fair price proposal awaiting selection." },
    });
    const { bid: bid3 } = (await p3Res.json()) as { bid: { id: string } };

    // Provider 1 submits fresh bid that will be ACCEPTED
    const p1FreshRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: {
        proposedPricePaise: 52000,
        message: "Competitive proposal matching all deliverables.",
      },
    });
    const { bid: winningBid } = (await p1FreshRes.json()) as { bid: { id: string } };

    // Only requester can reject or accept
    assert.equal(
      (await apiFetch(`/api/bids/${bid2.id}/reject`, { method: "POST", cookie: peerCookie }))
        .status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${winningBid.id}/accept`, {
          method: "POST",
          cookie: provider1Cookie,
        })
      ).status,
      403,
    );

    // Requester rejects bid2 manually -> rejected bid cannot be edited or accepted
    assert.equal(
      (await apiFetch(`/api/bids/${bid2.id}/reject`, { method: "POST", cookie: requesterCookie }))
        .status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${bid2.id}`, {
          method: "PATCH",
          cookie: provider2Cookie,
          body: { proposedPricePaise: 50000 },
        })
      ).status,
      409,
    );

    // Requester accepts Provider 1's winning bid atomically
    const acceptRes = await apiFetch(`/api/bids/${winningBid.id}/accept`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(acceptRes.status, 200);
    const acceptJson = (await acceptRes.json()) as {
      bid: { id: string; status: string };
      agreement: {
        id: string;
        agreedPricePaise: number;
        agreedDeadline: string;
        status: string;
        acceptedBidId: string;
        requesterId: string;
        providerId: string;
      };
    };

    assert.equal(acceptJson.bid.status, BidStatus.ACCEPTED);
    assert.equal(acceptJson.agreement.status, JobAgreementStatus.ACTIVE);
    assert.equal(acceptJson.agreement.acceptedBidId, winningBid.id);
    assert.equal(acceptJson.agreement.agreedPricePaise, 52000);
    assert.equal(acceptJson.agreement.agreedDeadline, reqItem.deadline);
    assert.equal(acceptJson.agreement.providerId, provider1UserId);

    // Verify all statuses in DB: bid3 -> REJECTED, withdrawnBid stays WITHDRAWN, request -> AWARDED
    const prisma = getPrismaClient();
    const dbBids = await prisma.bid.findMany({ where: { assignmentRequestId: reqItem.id } });
    const statusMap = Object.fromEntries(dbBids.map((b) => [b.id, b.status]));
    assert.equal(statusMap[winningBid.id], BidStatus.ACCEPTED);
    assert.equal(statusMap[bid2.id], BidStatus.REJECTED);
    assert.equal(statusMap[bid3.id], BidStatus.REJECTED);
    assert.equal(statusMap[withdrawnBid.id], BidStatus.WITHDRAWN);

    // Accepted bid cannot be edited or withdrawn
    assert.equal(
      (
        await apiFetch(`/api/bids/${winningBid.id}`, {
          method: "PATCH",
          cookie: provider1Cookie,
          body: { proposedPricePaise: 99900 },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${winningBid.id}/withdraw`, {
          method: "POST",
          cookie: provider1Cookie,
        })
      ).status,
      409,
    );

    // Awarded request blocks new bids, editing, reopening, and deletion
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
          method: "POST",
          cookie: peerCookie,
          body: { proposedPricePaise: 40000, message: "Trying to bid on awarded request." },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { budgetPaise: 10000 },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { status: AssignmentRequestStatus.OPEN },
        })
      ).status,
      409,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
          method: "DELETE",
          cookie: requesterCookie,
        })
      ).status,
      409,
    );

    // Agreement access: Requester and Selected Provider can view; Peer, losing Provider 2, and College B get 404
    const agreementId = acceptJson.agreement.id;
    assert.equal(
      (await apiFetch(`/api/agreements/${agreementId}`, { cookie: requesterCookie })).status,
      200,
    );
    assert.equal(
      (await apiFetch(`/api/agreements/${agreementId}`, { cookie: provider1Cookie })).status,
      200,
    );
    assert.equal(
      (await apiFetch(`/api/agreements/${agreementId}`, { cookie: provider2Cookie })).status,
      404,
    );
    assert.equal(
      (await apiFetch(`/api/agreements/${agreementId}`, { cookie: peerCookie })).status,
      404,
    );
    assert.equal(
      (await apiFetch(`/api/agreements/${agreementId}`, { cookie: collegeBStudentCookie })).status,
      404,
    );

    // Unrelated user viewing request detail sees request is AWARDED but NEVER sees private agreement
    const peerDetailRes = await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
      cookie: peerCookie,
    });
    assert.equal(peerDetailRes.status, 200);
    const peerDetailJson = (await peerDetailRes.json()) as {
      request: { status: string; agreement: unknown };
    };
    assert.equal(peerDetailJson.request.status, AssignmentRequestStatus.AWARDED);
    assert.equal(peerDetailJson.request.agreement, null);

    // Provider 1 sees agreement in GET /api/agreements/me?role=PROVIDER
    const myAgreementsRes = await apiFetch("/api/agreements/me?role=PROVIDER", {
      cookie: provider1Cookie,
    });
    assert.equal(myAgreementsRes.status, 200);
    const myAgreementsJson = (await myAgreementsRes.json()) as {
      agreements: Array<{ id: string }>;
    };
    assert.ok(myAgreementsJson.agreements.some((a) => a.id === agreementId));
  });

  void it("prevents double-award under concurrent acceptance of two different bids on the same request", async () => {
    const reqItem = await createOpenRequest(requesterCookie, "concurrent-accept", 65000);

    const [b1Res, b2Res, b3Res] = await Promise.all([
      apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
        method: "POST",
        cookie: provider1Cookie,
        body: { proposedPricePaise: 51000, message: "Concurrent race candidate bid number 1." },
      }),
      apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
        method: "POST",
        cookie: provider2Cookie,
        body: { proposedPricePaise: 49000, message: "Concurrent race candidate bid number 2." },
      }),
      apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
        method: "POST",
        cookie: provider3Cookie,
        body: {
          proposedPricePaise: 53000,
          message: "Third pending candidate bid awaiting outcome.",
        },
      }),
    ]);

    assert.equal(b1Res.status, 201);
    assert.equal(b2Res.status, 201);
    assert.equal(b3Res.status, 201);

    const { bid: bid1 } = (await b1Res.json()) as { bid: { id: string; providerId: string } };
    const { bid: bid2 } = (await b2Res.json()) as { bid: { id: string; providerId: string } };
    const { bid: bid3 } = (await b3Res.json()) as { bid: { id: string } };

    // Fire two accept calls simultaneously for DIFFERENT bids on the SAME request
    const [acceptOneRes, acceptTwoRes] = await Promise.all([
      apiFetch(`/api/bids/${bid1.id}/accept`, { method: "POST", cookie: requesterCookie }),
      apiFetch(`/api/bids/${bid2.id}/accept`, { method: "POST", cookie: requesterCookie }),
    ]);

    const statuses = [acceptOneRes.status, acceptTwoRes.status].sort((a, b) => a - b);
    assert.deepEqual(
      statuses,
      [200, 409],
      `Expected exactly one 200 and one 409 conflict, got ${statuses.join(", ")}`,
    );

    const winnerRes = acceptOneRes.status === 200 ? acceptOneRes : acceptTwoRes;
    const loserRes = acceptOneRes.status === 409 ? acceptOneRes : acceptTwoRes;
    const winnerJson = (await winnerRes.json()) as {
      bid: { id: string; providerId: string };
      agreement: {
        id: string;
        acceptedBidId: string;
        providerId: string;
        agreedPricePaise: number;
      };
    };
    const loserJson = (await loserRes.json()) as { error: { code: string } };
    assert.equal(loserJson.error.code, "REQUEST_ALREADY_AWARDED");

    // Third bid cannot be accepted afterwards either
    assert.equal(
      (await apiFetch(`/api/bids/${bid3.id}/accept`, { method: "POST", cookie: requesterCookie }))
        .status,
      409,
    );

    // Assert exact database invariants after concurrent execution
    const prisma = getPrismaClient();
    const [dbRequest, dbBids, dbAgreements] = await Promise.all([
      prisma.assignmentRequest.findUniqueOrThrow({ where: { id: reqItem.id } }),
      prisma.bid.findMany({ where: { assignmentRequestId: reqItem.id } }),
      prisma.jobAgreement.findMany({ where: { assignmentRequestId: reqItem.id } }),
    ]);

    assert.equal(dbRequest.status, AssignmentRequestStatus.AWARDED);
    assert.equal(dbRequest.selectedProviderId, winnerJson.bid.providerId);
    assert.ok(dbRequest.awardedAt);

    const acceptedBids = dbBids.filter((b) => b.status === BidStatus.ACCEPTED);
    const rejectedBids = dbBids.filter((b) => b.status === BidStatus.REJECTED);
    const pendingBids = dbBids.filter((b) => b.status === BidStatus.PENDING);

    assert.equal(acceptedBids.length, 1);
    assert.equal(acceptedBids[0]!.id, winnerJson.bid.id);
    assert.equal(rejectedBids.length, 2);
    assert.equal(pendingBids.length, 0);

    assert.equal(dbAgreements.length, 1);
    assert.equal(dbAgreements[0]!.id, winnerJson.agreement.id);
    assert.equal(dbAgreements[0]!.acceptedBidId, acceptedBids[0]!.id);
    assert.equal(dbAgreements[0]!.providerId, acceptedBids[0]!.providerId);
    assert.equal(dbAgreements[0]!.agreedPricePaise, acceptedBids[0]!.proposedPricePaise);
    assert.ok(dbRequest.selectedProviderId);
    assert.ok([provider1UserId, provider2UserId].includes(dbRequest.selectedProviderId));
  });

  void it("computes market insights, supports oldest sort, and tracks budget edits without altering existing bids", async () => {
    const reqItem = await createOpenRequest(requesterCookie, "insights-budget", 50000);

    // Non-owner cannot view insights endpoint either
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/bids/insights`, {
          cookie: provider1Cookie,
        })
      ).status,
      403,
    );

    // Empty request returns null bid stats & zero active count
    const emptyInsightsRes = await apiFetch(
      `/api/assignment-requests/${reqItem.id}/bids/insights`,
      { cookie: requesterCookie },
    );
    assert.equal(emptyInsightsRes.status, 200);
    const emptyInsightsJson = (await emptyInsightsRes.json()) as {
      insights: {
        originalBudgetPaise: number;
        currentBudgetPaise: number;
        lowestBidPaise: number | null;
        highestBidPaise: number | null;
        averageBidPaise: number | null;
        activeBidCount: number;
      };
    };
    assert.deepEqual(emptyInsightsJson.insights, {
      originalBudgetPaise: 50000,
      currentBudgetPaise: 50000,
      lowestBidPaise: null,
      highestBidPaise: null,
      averageBidPaise: null,
      activeBidCount: 0,
    });

    // Submit 3 bids sequentially so createdAt ordering for oldest vs newest is deterministic
    const b1Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: { proposedPricePaise: 45000, message: "First submitted bid for ₹450." },
    });
    assert.equal(b1Res.status, 201);
    const { bid: bid1 } = (await b1Res.json()) as { bid: { id: string } };

    const b2Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider2Cookie,
      body: { proposedPricePaise: 30000, message: "Second submitted bid for ₹300." },
    });
    assert.equal(b2Res.status, 201);
    const { bid: bid2 } = (await b2Res.json()) as { bid: { id: string } };

    const b3Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider3Cookie,
      body: { proposedPricePaise: 60000, message: "Third submitted bid for ₹600." },
    });
    assert.equal(b3Res.status, 201);
    const { bid: bid3 } = (await b3Res.json()) as { bid: { id: string } };

    // Withdraw bid3 -> insights must exclude withdrawn bid and count 2 active bids (45000 & 30000)
    assert.equal(
      (await apiFetch(`/api/bids/${bid3.id}/withdraw`, { method: "POST", cookie: provider3Cookie }))
        .status,
      200,
    );

    const oldestSortedRes = await apiFetch(
      `/api/assignment-requests/${reqItem.id}/bids?sort=oldest`,
      { cookie: requesterCookie },
    );
    assert.equal(oldestSortedRes.status, 200);
    const oldestSortedJson = (await oldestSortedRes.json()) as {
      bids: Array<{ id: string; proposedPricePaise: number }>;
      insights: {
        originalBudgetPaise: number;
        currentBudgetPaise: number;
        lowestBidPaise: number | null;
        highestBidPaise: number | null;
        averageBidPaise: number | null;
        activeBidCount: number;
      };
    };
    assert.deepEqual(
      oldestSortedJson.bids.map((b) => b.id),
      [bid1.id, bid2.id],
    );
    assert.deepEqual(oldestSortedJson.insights, {
      originalBudgetPaise: 50000,
      currentBudgetPaise: 50000,
      lowestBidPaise: 30000,
      highestBidPaise: 45000,
      averageBidPaise: 37500,
      activeBidCount: 2,
    });

    // Non-owner cannot edit budget
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/budget`, {
          method: "PATCH",
          cookie: provider1Cookie,
          body: { budgetPaise: 40000 },
        })
      ).status,
      403,
    );

    // Owner updates budget to 40000 -> originalBudgetPaise preserved, existing bids untouched, pending bidders notified
    const editBudgetRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/budget`, {
      method: "PATCH",
      cookie: requesterCookie,
      body: { budgetPaise: 40000, reason: "Adjusted to align with peer bids" },
    });
    assert.equal(editBudgetRes.status, 200);
    const editBudgetJson = (await editBudgetRes.json()) as {
      request: {
        budgetPaise: number;
        originalBudgetPaise: number;
        budgetHistory: Array<{
          previousBudgetPaise: number;
          newBudgetPaise: number;
          reason: string | null;
        }>;
      };
    };
    assert.equal(editBudgetJson.request.budgetPaise, 40000);
    assert.equal(editBudgetJson.request.originalBudgetPaise, 50000);
    assert.equal(editBudgetJson.request.budgetHistory.length, 1);
    assert.equal(editBudgetJson.request.budgetHistory[0]!.previousBudgetPaise, 50000);
    assert.equal(editBudgetJson.request.budgetHistory[0]!.newBudgetPaise, 40000);
    assert.equal(
      editBudgetJson.request.budgetHistory[0]!.reason,
      "Adjusted to align with peer bids",
    );

    // Reject bid2 -> excluded from active insights, leaving only bid1 (45000)
    assert.equal(
      (await apiFetch(`/api/bids/${bid2.id}/reject`, { method: "POST", cookie: requesterCookie }))
        .status,
      200,
    );

    const afterRejectInsightsRes = await apiFetch(
      `/api/assignment-requests/${reqItem.id}/bids/insights`,
      { cookie: requesterCookie },
    );
    assert.equal(afterRejectInsightsRes.status, 200);
    const afterRejectInsightsJson = (await afterRejectInsightsRes.json()) as {
      insights: {
        originalBudgetPaise: number;
        currentBudgetPaise: number;
        lowestBidPaise: number | null;
        highestBidPaise: number | null;
        averageBidPaise: number | null;
        activeBidCount: number;
      };
    };
    assert.deepEqual(afterRejectInsightsJson.insights, {
      originalBudgetPaise: 50000,
      currentBudgetPaise: 40000,
      lowestBidPaise: 45000,
      highestBidPaise: 45000,
      averageBidPaise: 45000,
      activeBidCount: 1,
    });

    // Verify BUDGET_UPDATED & BID_REJECTED notifications and unmodified bid prices
    const prisma = getPrismaClient();
    const [p1Bids, p1Notifs, p2Notifs] = await Promise.all([
      prisma.bid.findUniqueOrThrow({ where: { id: bid1.id } }),
      prisma.notification.findMany({
        where: {
          userId: provider1UserId,
          entityId: reqItem.id,
          type: NotificationType.BUDGET_UPDATED,
        },
      }),
      prisma.notification.findMany({
        where: { userId: provider2UserId, entityId: bid2.id, type: NotificationType.BID_REJECTED },
      }),
    ]);
    assert.equal(p1Bids.proposedPricePaise, 45000);
    assert.equal(p1Notifs.length, 1);
    assert.equal(p2Notifs.length, 1);

    // Accept bid1 -> subsequent budget edit is blocked with 409
    assert.equal(
      (await apiFetch(`/api/bids/${bid1.id}/accept`, { method: "POST", cookie: requesterCookie }))
        .status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/budget`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { budgetPaise: 35000 },
        })
      ).status,
      409,
    );
  });

  void it("notifies losing pending bidders with BID_REJECTED when another proposal is accepted", async () => {
    const reqItem = await createOpenRequest(requesterCookie, "accept-notifs", 48000);

    const b1Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: { proposedPricePaise: 42000, message: "Bid 1 ready to deliver on schedule." },
    });
    const b2Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider2Cookie,
      body: { proposedPricePaise: 46000, message: "Bid 2 competing offer for the task." },
    });
    assert.equal(b1Res.status, 201);
    assert.equal(b2Res.status, 201);
    const { bid: bid1 } = (await b1Res.json()) as { bid: { id: string } };
    const { bid: bid2 } = (await b2Res.json()) as { bid: { id: string } };

    // Accept bid1 -> provider1 gets BID_ACCEPTED, provider2 gets BID_REJECTED, requester received BID_RECEIVED
    const acceptRes = await apiFetch(`/api/bids/${bid1.id}/accept`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(acceptRes.status, 200);
    const { agreement } = (await acceptRes.json()) as { agreement: { id: string } };

    const prisma = getPrismaClient();
    const [reqNotifs, winnerNotifs, loserNotifs] = await Promise.all([
      prisma.notification.findMany({
        where: { entityId: reqItem.id, type: NotificationType.BID_RECEIVED },
      }),
      prisma.notification.findMany({
        where: {
          userId: provider1UserId,
          entityId: agreement.id,
          type: NotificationType.BID_ACCEPTED,
        },
      }),
      prisma.notification.findMany({
        where: { userId: provider2UserId, entityId: bid2.id, type: NotificationType.BID_REJECTED },
      }),
    ]);

    assert.equal(reqNotifs.length, 2);
    assert.equal(winnerNotifs.length, 1);
    assert.equal(loserNotifs.length, 1);
  });

  void it("exposes requesterId, My Requests bid insights, and strict creator vs bidder visibility (Account A / B / C flow)", async () => {
    const meRes = await apiFetch("/api/auth/me", { cookie: requesterCookie });
    assert.equal(meRes.status, 200);
    const { user: accountAUser } = (await meRes.json()) as { user: { id: string } };
    const requesterUserId = accountAUser.id;

    // Account A creates assignment with ₹120 (12000 paise) budget
    const reqItem = await createOpenRequest(requesterCookie, "creator-visibility", 12000);

    // Account B opens Account A's assignment -> isOwner false, submits ₹110 bid
    const bViewRes = await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
      cookie: provider1Cookie,
    });
    assert.equal(bViewRes.status, 200);
    const bViewJson = (await bViewRes.json()) as {
      request: { isOwner: boolean; requesterId: string; myBid: unknown };
    };
    assert.equal(bViewJson.request.isOwner, false);
    assert.equal(bViewJson.request.requesterId, requesterUserId);
    assert.equal(bViewJson.request.myBid, null);

    const bBidRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: { proposedPricePaise: 11000, message: "Account B bid for ₹110." },
    });
    assert.equal(bBidRes.status, 201);

    // Account C opens same assignment -> cannot see Account B's bid, submits ₹100 bid
    const cViewRes = await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
      cookie: provider2Cookie,
    });
    assert.equal(cViewRes.status, 200);
    const cViewJson = (await cViewRes.json()) as {
      request: { isOwner: boolean; myBid: unknown };
    };
    assert.equal(cViewJson.request.isOwner, false);
    assert.equal(cViewJson.request.myBid, null);
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, { cookie: provider2Cookie }))
        .status,
      403,
    );

    const cBidRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider2Cookie,
      body: { proposedPricePaise: 10000, message: "Account C bid for ₹100." },
    });
    assert.equal(cBidRes.status, 201);

    // Account A opens My Requests -> sees Received Bids = 2, Pending Decisions = 2, unread notifications, and insights
    const myReqsRes = await apiFetch("/api/assignment-requests/me", { cookie: requesterCookie });
    assert.equal(myReqsRes.status, 200);
    const myReqsJson = (await myReqsRes.json()) as {
      requests: Array<{
        id: string;
        requesterId: string;
        isOwner: boolean;
        proposalCount: number;
        pendingProposalCount: number;
        unreadBidNotificationCount: number;
        bidInsights: {
          originalBudgetPaise: number;
          currentBudgetPaise: number;
          lowestBidPaise: number | null;
          highestBidPaise: number | null;
          averageBidPaise: number | null;
          activeBidCount: number;
        };
      }>;
    };
    const ownedItem = myReqsJson.requests.find((r) => r.id === reqItem.id);
    assert.ok(ownedItem);
    assert.equal(ownedItem.requesterId, requesterUserId);
    assert.equal(ownedItem.isOwner, true);
    assert.equal(ownedItem.proposalCount, 2);
    assert.equal(ownedItem.pendingProposalCount, 2);
    assert.equal(ownedItem.unreadBidNotificationCount, 2);
    assert.deepEqual(ownedItem.bidInsights, {
      originalBudgetPaise: 12000,
      currentBudgetPaise: 12000,
      lowestBidPaise: 10000,
      highestBidPaise: 11000,
      averageBidPaise: 10500,
      activeBidCount: 2,
    });

    // Account A opens detail & Received Bids -> sees both ₹100 and ₹110 bids and ₹105 avg
    const aDetailRes = await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
      cookie: requesterCookie,
    });
    assert.equal(aDetailRes.status, 200);
    const aDetailJson = (await aDetailRes.json()) as {
      request: { isOwner: boolean; requesterId: string };
    };
    assert.equal(aDetailJson.request.isOwner, true);
    assert.equal(aDetailJson.request.requesterId, requesterUserId);

    const aBidsRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids?sort=price_asc`, {
      cookie: requesterCookie,
    });
    assert.equal(aBidsRes.status, 200);
    const aBidsJson = (await aBidsRes.json()) as {
      bids: Array<{ id: string; proposedPricePaise: number; providerId: string }>;
      insights: {
        originalBudgetPaise: number;
        lowestBidPaise: number | null;
        highestBidPaise: number | null;
        averageBidPaise: number | null;
        activeBidCount: number;
      };
    };
    assert.equal(aBidsJson.bids.length, 2);
    assert.deepEqual(
      aBidsJson.bids.map((b) => b.proposedPricePaise),
      [10000, 11000],
    );
    assert.equal(aBidsJson.insights.lowestBidPaise, 10000);
    assert.equal(aBidsJson.insights.highestBidPaise, 11000);
    assert.equal(aBidsJson.insights.averageBidPaise, 10500);
    assert.equal(aBidsJson.insights.activeBidCount, 2);

    // Account B cannot see Account C's bid via request detail, /bids, /insights, or public profile
    const bAfterRes = await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
      cookie: provider1Cookie,
    });
    assert.equal(bAfterRes.status, 200);
    const bAfterJson = (await bAfterRes.json()) as {
      request: { isOwner: boolean; myBid: { proposedPricePaise: number } | null };
    };
    assert.equal(bAfterJson.request.isOwner, false);
    assert.equal(bAfterJson.request.myBid?.proposedPricePaise, 11000);
    assert.equal(
      (await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, { cookie: provider1Cookie }))
        .status,
      403,
    );
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}/bids/insights`, {
          cookie: provider1Cookie,
        })
      ).status,
      403,
    );

    const cProfileRes = await apiFetch(`/api/profiles/p4_p2_${RUN_ID}`, {
      cookie: provider1Cookie,
    });
    assert.equal(cProfileRes.status, 200);
    const cProfileText = await cProfileRes.text();
    assert.equal(cProfileText.includes("Account C bid"), false);

    // Accept Account C's ₹100 bid -> activeBidCount drops to 0 while ACCEPTED bid remains accessible via status=ACCEPTED
    const acceptLowestRes = await apiFetch(`/api/bids/${aBidsJson.bids[0]!.id}/accept`, {
      method: "POST",
      cookie: requesterCookie,
    });
    assert.equal(acceptLowestRes.status, 200);

    const postAwardAcceptedRes = await apiFetch(
      `/api/assignment-requests/${reqItem.id}/bids?status=ACCEPTED`,
      { cookie: requesterCookie },
    );
    assert.equal(postAwardAcceptedRes.status, 200);
    const postAwardJson = (await postAwardAcceptedRes.json()) as {
      bids: Array<{ proposedPricePaise: number; status: string }>;
      insights: { activeBidCount: number; lowestBidPaise: number | null };
    };
    assert.equal(postAwardJson.bids.length, 1);
    assert.equal(postAwardJson.bids[0]!.status, BidStatus.ACCEPTED);
    assert.equal(postAwardJson.insights.activeBidCount, 0);
    assert.equal(postAwardJson.insights.lowestBidPaise, null);
  });

  void it("supports transparent anonymized bidding insights for Makers and non-bidding browsers without leaking competitor identities", async () => {
    // Account A (Client) posts task with ₹120 (12000 paise) budget
    const reqItem = await createOpenRequest(requesterCookie, "transparent-bidding", 12000);

    // Non-bidding student (provider3) can inspect public market pricing before placing first bid
    const beforeBidInsightsRes = await apiFetch(`/api/assignments/${reqItem.id}/bidding-insights`, {
      cookie: provider3Cookie,
    });
    assert.equal(beforeBidInsightsRes.status, 200);
    const beforeBidJson = (await beforeBidInsightsRes.json()) as {
      stats: { activeBidCount: number; lowestBidPaise: number | null };
      myPosition: unknown;
      bids: unknown[];
    };
    assert.equal(beforeBidJson.stats.activeBidCount, 0);
    assert.equal(beforeBidJson.stats.lowestBidPaise, null);
    assert.equal(beforeBidJson.myPosition, null);
    assert.equal(beforeBidJson.bids.length, 0);

    // Account B (Maker) submits ₹115 (11500 paise) bid
    const b1Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider1Cookie,
      body: {
        proposedPricePaise: 11500,
        message: "Secret Maker B pitch with private contact context.",
      },
    });
    assert.equal(b1Res.status, 201);
    const { bid: makerBBid } = (await b1Res.json()) as { bid: { id: string } };

    // Account C (Maker) submits ₹95 (9500 paise) bid
    const b2Res = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      method: "POST",
      cookie: provider2Cookie,
      body: {
        proposedPricePaise: 9500,
        message: "Secret Maker C pitch for competitive ₹95 completion.",
      },
    });
    assert.equal(b2Res.status, 201);
    const { bid: makerCBid } = (await b2Res.json()) as { bid: { id: string } };

    // Client Account A sees complete proposals with identities and messages
    const clientBidsRes = await apiFetch(`/api/assignment-requests/${reqItem.id}/bids`, {
      cookie: requesterCookie,
    });
    assert.equal(clientBidsRes.status, 200);
    const clientBidsJson = (await clientBidsRes.json()) as {
      bids: Array<{ message: string; provider: { fullName: string; username: string } }>;
    };
    assert.equal(clientBidsJson.bids.length, 2);
    assert.ok(clientBidsJson.bids.some((b) => b.message.includes("Secret Maker B")));
    assert.ok(clientBidsJson.bids.some((b) => b.message.includes("Secret Maker C")));
    assert.ok(clientBidsJson.bids.some((b) => b.provider.username === `p4_p1_${RUN_ID}`));
    assert.ok(clientBidsJson.bids.some((b) => b.provider.username === `p4_p2_${RUN_ID}`));

    // Maker Account B sees ₹115 own bid, ₹95 competing bid, lowest ₹95, avg ₹105, zero identities/messages
    const makerBInsightsRes = await apiFetch(
      `/api/assignments/${reqItem.id}/bidding-insights?sort=price_asc`,
      { cookie: provider1Cookie },
    );
    assert.equal(makerBInsightsRes.status, 200);
    const makerBRaw = await makerBInsightsRes.text();
    assert.equal(makerBRaw.includes("Secret Maker"), false);
    assert.equal(makerBRaw.includes(`p4_p2_${RUN_ID}`), false);
    assert.equal(makerBRaw.includes(provider2UserId), false);
    assert.equal(makerBRaw.includes("Provider Two"), false);

    const makerBData = JSON.parse(makerBRaw) as {
      stats: {
        originalBudgetPaise: number;
        activeBidCount: number;
        lowestBidPaise: number;
        highestBidPaise: number;
        averageBidPaise: number;
      };
      myPosition: {
        proposedPricePaise: number;
        rank: number;
        differenceFromLowestPaise: number;
        differenceFromOriginalBudgetPaise: number;
      } | null;
      bids: Array<{
        proposedPricePaise: number;
        isOwnBid: boolean;
        isLowestBid: boolean;
      }>;
    };
    assert.equal(makerBData.stats.originalBudgetPaise, 12000);
    assert.equal(makerBData.stats.activeBidCount, 2);
    assert.equal(makerBData.stats.lowestBidPaise, 9500);
    assert.equal(makerBData.stats.highestBidPaise, 11500);
    assert.equal(makerBData.stats.averageBidPaise, 10500);
    assert.equal(makerBData.myPosition?.proposedPricePaise, 11500);
    assert.equal(makerBData.myPosition?.rank, 2);
    assert.equal(makerBData.myPosition?.differenceFromLowestPaise, 2000);
    assert.equal(makerBData.myPosition?.differenceFromOriginalBudgetPaise, -500);
    assert.deepEqual(
      makerBData.bids.map((b) => [b.proposedPricePaise, b.isOwnBid, b.isLowestBid]),
      [
        [9500, false, true],
        [11500, true, false],
      ],
    );

    // Maker Account C sees ₹95 own bid (rank #1), ₹115 competing bid, avg ₹105, zero identities/messages
    const makerCInsightsRes = await apiFetch(
      `/api/assignments/${reqItem.id}/bidding-insights?sort=price_desc`,
      { cookie: provider2Cookie },
    );
    assert.equal(makerCInsightsRes.status, 200);
    const makerCRaw = await makerCInsightsRes.text();
    assert.equal(makerCRaw.includes("Secret Maker"), false);
    assert.equal(makerCRaw.includes(`p4_p1_${RUN_ID}`), false);
    assert.equal(makerCRaw.includes(provider1UserId), false);
    assert.equal(makerCRaw.includes("Provider One"), false);

    const makerCData = JSON.parse(makerCRaw) as typeof makerBData;
    assert.equal(makerCData.stats.lowestBidPaise, 9500);
    assert.equal(makerCData.stats.averageBidPaise, 10500);
    assert.equal(makerCData.myPosition?.proposedPricePaise, 9500);
    assert.equal(makerCData.myPosition?.rank, 1);
    assert.equal(makerCData.myPosition?.differenceFromLowestPaise, 0);
    assert.deepEqual(
      makerCData.bids.map((b) => [b.proposedPricePaise, b.isOwnBid, b.isLowestBid]),
      [
        [11500, false, false],
        [9500, true, true],
      ],
    );

    // Editing Maker B's bid updates insights dynamically (11500 -> 9000 => avg 9250)
    assert.equal(
      (
        await apiFetch(`/api/bids/${makerBBid.id}`, {
          method: "PATCH",
          cookie: provider1Cookie,
          body: { proposedPricePaise: 9000 },
        })
      ).status,
      200,
    );
    const afterEditJson = (await (
      await apiFetch(`/api/assignments/${reqItem.id}/bidding-insights`, { cookie: provider3Cookie })
    ).json()) as typeof makerBData;
    assert.equal(afterEditJson.stats.lowestBidPaise, 9000);
    assert.equal(afterEditJson.stats.highestBidPaise, 9500);
    assert.equal(afterEditJson.stats.averageBidPaise, 9250);
    assert.equal(afterEditJson.stats.activeBidCount, 2);

    // Withdrawing Maker C's bid removes it from active stats (1 active bid left at 9000)
    assert.equal(
      (
        await apiFetch(`/api/bids/${makerCBid.id}/withdraw`, {
          method: "POST",
          cookie: provider2Cookie,
        })
      ).status,
      200,
    );
    const afterWithdrawJson = (await (
      await apiFetch(`/api/assignments/${reqItem.id}/bidding-insights`, { cookie: provider3Cookie })
    ).json()) as typeof makerBData;
    assert.equal(afterWithdrawJson.stats.activeBidCount, 1);
    assert.equal(afterWithdrawJson.stats.lowestBidPaise, 9000);
    assert.equal(afterWithdrawJson.stats.averageBidPaise, 9000);

    // Closed request reflects CLOSED status clearly
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { status: AssignmentRequestStatus.CLOSED },
        })
      ).status,
      200,
    );
    const closedJson = (await (
      await apiFetch(`/api/assignments/${reqItem.id}/bidding-insights`, { cookie: provider3Cookie })
    ).json()) as { requestStatus: string };
    assert.equal(closedJson.requestStatus, AssignmentRequestStatus.CLOSED);

    // Reopen and accept Maker B's bid -> AWARDED reflects anonymized acceptedBid without identities/messages
    assert.equal(
      (
        await apiFetch(`/api/assignment-requests/${reqItem.id}`, {
          method: "PATCH",
          cookie: requesterCookie,
          body: { status: AssignmentRequestStatus.OPEN },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await apiFetch(`/api/bids/${makerBBid.id}/accept`, {
          method: "POST",
          cookie: requesterCookie,
        })
      ).status,
      200,
    );
    const awardedRes = await apiFetch(`/api/assignments/${reqItem.id}/bidding-insights`, {
      cookie: provider3Cookie,
    });
    assert.equal(awardedRes.status, 200);
    const awardedRaw = await awardedRes.text();
    assert.equal(awardedRaw.includes("Secret Maker"), false);
    assert.equal(awardedRaw.includes(`p4_p1_${RUN_ID}`), false);
    const awardedJson = JSON.parse(awardedRaw) as {
      requestStatus: string;
      stats: { activeBidCount: number };
      acceptedBid: { proposedPricePaise: number; isOwnBid: boolean } | null;
    };
    assert.equal(awardedJson.requestStatus, AssignmentRequestStatus.AWARDED);
    assert.equal(awardedJson.stats.activeBidCount, 0);
    assert.equal(awardedJson.acceptedBid?.proposedPricePaise, 9000);
    assert.equal(awardedJson.acceptedBid?.isOwnBid, false);
  });
});
