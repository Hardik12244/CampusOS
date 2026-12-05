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
});
