import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  AGREEMENT_STATUS_META,
  ASSIGNMENT_CATEGORIES,
  BID_STATUS_META,
  DELIVERABLE_ACCEPT_EXTENSIONS,
  JOB_STATUS_META,
  STATUS_META,
  formatFileSize,
  formatInrFromPaise,
  getAttachmentAccessUrl,
  getJobDeliverableAccessUrl,
  validateAssignmentDescription,
} from "./assignments";

void describe("Assignment frontend helpers", () => {
  void it("exposes all 8 expected service categories", () => {
    assert.equal(ASSIGNMENT_CATEGORIES.length, 8);
  });

  void it("exposes request, bid, and agreement status metadata", () => {
    assert.equal(STATUS_META.AWARDED.label, "Awarded");
    assert.equal(BID_STATUS_META.PENDING.label, "Pending review");
    assert.equal(BID_STATUS_META.ACCEPTED.label, "Accepted");
    assert.equal(AGREEMENT_STATUS_META.ACTIVE.label, "Active agreement");
    assert.equal(JOB_STATUS_META.AWARDED.label, "Awarded");
    assert.equal(JOB_STATUS_META.REVISION_REQUESTED.label, "Revision Requested");
    assert.equal(JOB_STATUS_META.COMPLETED.label, "Completed");
  });

  void it("builds authorized deliverable attachment URLs and extension rules", () => {
    assert.ok(DELIVERABLE_ACCEPT_EXTENSIONS.has(".docx"));
    assert.ok(DELIVERABLE_ACCEPT_EXTENSIONS.has(".pptx"));
    const dlUrl = getJobDeliverableAccessUrl("job_1", "sub_2", "att_3", true);
    assert.ok(dlUrl.endsWith("/api/jobs/job_1/submissions/sub_2/attachments/att_3?download=1"));
  });

  void it("formats INR paise amounts accurately", () => {
    assert.equal(formatInrFromPaise(40000), "₹400");
    assert.equal(formatInrFromPaise(45050), "₹450.50");
  });

  void it("formats file sizes cleanly", () => {
    assert.equal(formatFileSize(512), "512 B");
    assert.equal(formatFileSize(2048), "2.0 KB");
    assert.equal(formatFileSize(2 * 1024 * 1024), "2.0 MB");
  });

  void it("builds authorized attachment access URLs", () => {
    const viewUrl = getAttachmentAccessUrl("req_123", "att_456", false);
    const dlUrl = getAttachmentAccessUrl("req_123", "att_456", true);
    assert.ok(viewUrl.endsWith("/api/assignment-requests/req_123/attachments/att_456"));
    assert.ok(dlUrl.endsWith("/api/assignment-requests/req_123/attachments/att_456?download=1"));
  });

  void it("validates detailed description length consistently without blocking short valid boundaries", () => {
    assert.equal(validateAssignmentDescription(""), "Description must be at least 20 characters");
    assert.equal(
      validateAssignmentDescription("Too short text"),
      "Description must be at least 20 characters",
    );
    assert.equal(
      validateAssignmentDescription("   19 chars exactly!   "),
      "Description must be at least 20 characters",
    );
    assert.equal(validateAssignmentDescription("12345678901234567890"), null);
    assert.equal(
      validateAssignmentDescription("Please prepare handwritten OS Unit 1 notes with diagrams."),
      null,
    );
    assert.equal(
      validateAssignmentDescription("a".repeat(4001)),
      "Description must be at most 4000 characters",
    );
  });
});
