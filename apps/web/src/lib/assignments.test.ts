import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ASSIGNMENT_CATEGORIES,
  formatFileSize,
  formatInrFromPaise,
  getAttachmentAccessUrl,
} from "./assignments";

void describe("Assignment frontend helpers", () => {
  void it("exposes all 8 expected service categories", () => {
    assert.equal(ASSIGNMENT_CATEGORIES.length, 8);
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
});
