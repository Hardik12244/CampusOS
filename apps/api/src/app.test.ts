import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, describe, it } from "node:test";

// Set required test environment variables before importing app/env modules.
process.env.NODE_ENV = "test";
process.env.WEB_URL ??= "http://localhost:3000";
process.env.DATABASE_URL ??= "postgresql://campusos:campusos_dev_password@localhost:5432/campusos";

const { createApp } = await import("./app.js");
const { disconnectDatabase } = await import("@campus-os/database");

void describe("CampusOS API", () => {
  let server: http.Server;
  let baseUrl: string;

  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, "127.0.0.1", () => resolve());
    });
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
    await disconnectDatabase();
  });

  void it("GET /api/health returns 200 and service metadata", async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    assert.equal(response.status, 200);

    const body = (await response.json()) as {
      status: string;
      service: string;
      timestamp: string;
    };

    assert.equal(body.status, "ok");
    assert.equal(body.service, "campus-os-api");
    assert.ok(!Number.isNaN(Date.parse(body.timestamp)));
  });

  void it("returns 404 JSON for unknown routes", async () => {
    const response = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(response.status, 404);

    const body = (await response.json()) as {
      error: { code: string; message: string };
    };

    assert.equal(body.error.code, "NOT_FOUND");
  });
});
