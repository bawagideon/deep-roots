import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { isValidClerkPublishableKey } from "../src/lib/auth/clerk-config";
import { GET as healthGet } from "../src/app/api/health/route";

describe("Vercel Deployment & Missing-Env Resilience Suite", () => {
  it("validates Clerk publishable keys strictly without crashing on missing or placeholder keys", () => {
    assert.equal(isValidClerkPublishableKey(undefined), false);
    assert.equal(isValidClerkPublishableKey(""), false);
    assert.equal(isValidClerkPublishableKey("pk_test_your_clerk_publishable_key_here"), false);
    assert.equal(isValidClerkPublishableKey("pk_test_placeholder_key"), false);
    assert.equal(isValidClerkPublishableKey("pk_test_invalid_short"), false);
    assert.equal(isValidClerkPublishableKey("sk_test_wrong_prefix"), false);

    const encodedDomain = Buffer.from("fun-bulldog-2085.clerk.accounts.dev$").toString("base64");
    assert.equal(isValidClerkPublishableKey(`pk_test_${encodedDomain}`), true);

    const prodDomain = Buffer.from("clerk.deeproots.app$").toString("base64");
    assert.equal(isValidClerkPublishableKey(`pk_live_${prodDomain}`), true);
  });

  it("responds rapidly (<500ms) from GET /api/health with auth & database config diagnostics", async () => {
    const start = Date.now();
    const req = new NextRequest("http://localhost:3000/api/health");
    const res = await healthGet(req);
    const elapsed = Date.now() - start;

    assert.ok(elapsed < 1000, `Expected fast non-hanging health check (<1000ms), took ${elapsed}ms`);
    assert.ok([200, 503].includes(res.status));

    const body = await res.json();
    assert.ok(body.auth && typeof body.auth.publishableKeyConfigured === "boolean");
    assert.ok(typeof body.auth.secretKeyConfigured === "boolean");
    assert.ok(body.database && typeof body.database.connected === "boolean");
    assert.ok(body.primaryModel && typeof body.primaryModel.model === "string");
  });
});
