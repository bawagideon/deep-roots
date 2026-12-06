import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "crypto";
import { NextRequest } from "next/server";
import {
  detectSalientObjectsFromImageData,
  RealtimeObjectTracker,
  computeBoxIoU,
} from "../src/lib/vision/realtime-detector";
import { persistRootGraphToSupabase } from "../src/lib/persistence/roots-db";
import { SEEDED_ROOTS } from "../src/lib/constants";
import { isSubscriptionActive } from "../src/lib/security/entitlements";
import { normalizeCardStructure } from "../src/lib/ai/decomposition";
import { isExcerptGroundedInPassage } from "../src/lib/ai/evidence";
import { POST as evidencePost } from "../src/app/api/evidence/route";
import { POST as linkPost } from "../src/app/api/link/route";
import { POST as billingWebhookPost } from "../src/app/api/billing/webhook/route";

describe("V5 Behavioral Security, Billing, AI Grounding & Camera Vision Suite", () => {
  describe("1. Realtime Camera Object Detection & Tracker", () => {
    it("returns empty detections on a blank uniform frame", () => {
      const width = 160;
      const height = 200;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = 18;
        data[i + 1] = 24;
        data[i + 2] = 20;
        data[i + 3] = 255;
      }

      const detections = detectSalientObjectsFromImageData(data, width, height);
      assert.equal(detections.length, 0);
    });

    it("detects a high-contrast central object with centered normalized coordinates", () => {
      const width = 160;
      const height = 200;
      const data = new Uint8ClampedArray(width * height * 4);

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          const insideObject = x >= 48 && x <= 112 && y >= 56 && y <= 144;
          if (insideObject) {
            data[idx] = 255;
            data[idx + 1] = 200;
            data[idx + 2] = 87;
          } else {
            data[idx] = 14;
            data[idx + 1] = 20;
            data[idx + 2] = 17;
          }
          data[idx + 3] = 255;
        }
      }

      const detections = detectSalientObjectsFromImageData(data, width, height);
      assert.ok(detections.length >= 1, "Expected salient foreground object detection");

      const top = detections[0];
      const cx = top.x + top.width / 2;
      const cy = top.y + top.height / 2;
      assert.ok(cx > 0.3 && cx < 0.7, `Expected center x near 0.5, got ${cx}`);
      assert.ok(cy > 0.3 && cy < 0.7, `Expected center y near 0.5, got ${cy}`);
      assert.ok(top.confidence > 0.2);
    });

    it("smooths tracked regions across frames and locks after threshold (or immediately for barcodes)", () => {
      const tracker = new RealtimeObjectTracker({
        smoothingAlpha: 0.5,
        lockThresholdFrames: 4,
      });

      const iou = computeBoxIoU(
        { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
        { x: 0.22, y: 0.22, width: 0.4, height: 0.4 }
      );
      assert.ok(iou > 0.7);

      const frame1 = tracker.update([
        { x: 0.2, y: 0.2, width: 0.4, height: 0.4, confidence: 0.8, label: "Object", kind: "object" },
      ]);
      assert.equal(frame1[0].isLocked, false);
      assert.equal(frame1[0].lockFrames, 1);

      const frame2 = tracker.update([
        { x: 0.24, y: 0.2, width: 0.4, height: 0.4, confidence: 0.85, label: "Object", kind: "object" },
      ]);
      assert.equal(frame2[0].id, frame1[0].id);
      assert.equal(frame2[0].x, 0.22); // EMA smoothed midpoint

      tracker.update([
        { x: 0.22, y: 0.2, width: 0.4, height: 0.4, confidence: 0.85, label: "Object", kind: "object" },
      ]);
      const frame4 = tracker.update([
        { x: 0.22, y: 0.2, width: 0.4, height: 0.4, confidence: 0.88, label: "Object", kind: "object" },
      ]);
      assert.equal(frame4[0].lockFrames, 4);
      assert.equal(frame4[0].isLocked, true);

      const barcodeFrame = tracker.update([
        {
          x: 0.3,
          y: 0.3,
          width: 0.3,
          height: 0.15,
          confidence: 0.96,
          label: "Code: 9780143127741",
          kind: "barcode",
          rawValue: "9780143127741",
        },
      ]);
      assert.equal(barcodeFrame[0].kind, "barcode");
      assert.equal(barcodeFrame[0].isLocked, true);
    });
  });

  describe("2. Ownership, Subscription Expiry & AI Grounding Guards", () => {
    it("blocks overwriting seeded starter roots with 403 FORBIDDEN", async () => {
      const seeded = SEEDED_ROOTS[0];
      const res = await persistRootGraphToSupabase({
        userId: "user_attacker_123",
        root: seeded,
        edges: [],
      });

      assert.equal(res.ok, false);
      assert.equal(res.status, 403);
      assert.equal(res.code, "FORBIDDEN");
    });

    it("validates subscription expiry and cancellation strictly in isSubscriptionActive", () => {
      const future = new Date(Date.now() + 86_400_000).toISOString();
      const past = new Date(Date.now() - 86_400_000).toISOString();

      assert.equal(isSubscriptionActive({ status: "active", current_period_end: future }), true);
      assert.equal(isSubscriptionActive({ status: "trialing", current_period_end: future }), true);
      assert.equal(isSubscriptionActive({ status: "active", current_period_end: past }), false);
      assert.equal(isSubscriptionActive({ status: "canceled", current_period_end: future }), false);
      assert.equal(isSubscriptionActive(null), false);
    });

    it("rejects incomplete AI decompositions instead of inventing claims or placeholder components", () => {
      assert.throws(() =>
        normalizeCardStructure(
          {
            title: "Roman Concrete",
            oneLiner: "Self-healing volcanic mortar.",
            claims: [],
            root: { headline: "Lime clasts heal cracks", body: "Hot mixing leaves reactive lime." },
            layers: [
              { name: "Chemistry", summary: "Pozzolanic reaction" },
              { name: "History", summary: "Roman harbors" },
            ],
            components: [
              { name: "Volcanic Ash", role: "Silica source", hiddenFact: "From Pozzuoli" },
              { name: "Quicklime", role: "Binder", hiddenFact: "Exothermic slaking" },
              { name: "Seawater", role: "Hydration medium", hiddenFact: "Forms tobermorite" },
            ],
            lenses: ["origins"],
            nextQuestions: [{ text: "Why did medieval mortar crack?", kind: "compare" }],
            concepts: [{ label: "Pozzolana" }, { label: "Tobermorite" }],
          },
          "text"
        )
      );

      assert.throws(() =>
        normalizeCardStructure(
          {
            title: "Roman Concrete",
            oneLiner: "Self-healing volcanic mortar.",
            claims: [{ id: "c1", text: "Roman harbor concrete contains volcanic ash.", status: "established" }],
            root: { headline: "Lime clasts heal cracks", body: "Hot mixing leaves reactive lime.", claimIds: ["c1"] },
            layers: [
              { name: "Chemistry", summary: "Pozzolanic reaction", claimIds: ["c1"] },
              { name: "History", summary: "Roman harbors", claimIds: ["c1"] },
            ],
            components: [{ name: "Volcanic Ash", role: "Silica source", hiddenFact: "From Pozzuoli" }],
            lenses: ["origins"],
            nextQuestions: [{ text: "Why did medieval mortar crack?", kind: "compare" }],
            concepts: [{ label: "Pozzolana" }, { label: "Tobermorite" }],
          },
          "text"
        )
      );

      const normalized = normalizeCardStructure(
        {
          title: "Roman Concrete",
          oneLiner: "Self-healing volcanic mortar.",
          claims: [
            { id: "c1", text: "Roman harbor concrete incorporates volcanic pozzolana ash.", status: "unrecognized_tag" },
          ],
          root: { headline: "Lime clasts actively heal structural cracks", body: "Hot mixing preserves reactive lime clasts.", claimIds: ["c1"] },
          layers: [
            { name: "Materials Chemistry", summary: "Aluminosilicate reaction kinetics.", claimIds: ["c1"] },
            { name: "Maritime Trade", summary: "Export of Pozzuoli ash across Rome.", claimIds: ["c1"] },
          ],
          components: [
            { name: "Volcanic Ash", role: "Reactive silica donor", hiddenFact: "Sourced near Mount Vesuvius.", claimIds: ["c1"] },
            { name: "Lime Clasts", role: "Recrystallizing reservoir", hiddenFact: "Formed by hot-mixing quicklime.", claimIds: ["c1"] },
            { name: "Seawater", role: "Alkaline electrolyte", hiddenFact: "Crystallizes Al-tobermorite in pores.", claimIds: ["c1"] },
          ],
          lenses: ["origins", "tech"],
          nextQuestions: [{ text: "Why do modern Portland cements fail earlier in seawater?", kind: "compare" }],
          concepts: [{ label: "Pozzolana" }, { label: "Tobermorite" }],
        },
        "text"
      );

      assert.equal(normalized.claims[0].status, "interpretation");
      assert.equal(normalized.components.length, 3);
    });

    it("detects grounded vs ungrounded evidence excerpts", () => {
      const passage =
        "The Venetian quarantine period of forty days, known as quarantino, required arriving vessels to anchor offshore before unloading cargo.";
      assert.equal(
        isExcerptGroundedInPassage(
          "Venetian quarantine period of forty days, known as quarantino",
          passage
        ),
        true
      );
      assert.equal(
        isExcerptGroundedInPassage(
          "Maritime health boards were established in Amsterdam in 1899.",
          passage
        ),
        false
      );
    });
  });

  describe("3. API Payload Bounds, Quotas & Webhook Verification", () => {
    it("enforces payload limits and empty short-circuit in POST /api/evidence and POST /api/link", async () => {
      const oversizedEvidenceReq = new NextRequest("http://localhost:3000/api/evidence", {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "90000" },
        body: JSON.stringify({ claims: [] }),
      });
      const oversizedEvidenceRes = await evidencePost(oversizedEvidenceReq);
      assert.equal(oversizedEvidenceRes.status, 413);

      const emptyEvidenceReq = new NextRequest("http://localhost:3000/api/evidence", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ claims: [] }),
      });
      const emptyEvidenceRes = await evidencePost(emptyEvidenceReq);
      assert.equal(emptyEvidenceRes.status, 200);
      assert.deepEqual(await emptyEvidenceRes.json(), { claims: [] });

      const oversizeArrayReq = new NextRequest("http://localhost:3000/api/evidence", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          claims: Array.from({ length: 9 }, (_, i) => ({ id: `c${i}`, text: "Valid claim text", status: "established" })),
        }),
      });
      const oversizeArrayRes = await evidencePost(oversizeArrayReq);
      assert.equal(oversizeArrayRes.status, 400);

      const oversizedLinkReq = new NextRequest("http://localhost:3000/api/link", {
        method: "POST",
        headers: { "content-type": "application/json", "content-length": "200000" },
        body: JSON.stringify({}),
      });
      const oversizedLinkRes = await linkPost(oversizedLinkReq);
      assert.equal(oversizedLinkRes.status, 413);

      const noCandidateLinkReq = new NextRequest("http://localhost:3000/api/link", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newRoot: SEEDED_ROOTS[0], existingRoots: [SEEDED_ROOTS[0]] }),
      });
      const noCandidateLinkRes = await linkPost(noCandidateLinkReq);
      assert.equal(noCandidateLinkRes.status, 200);
      assert.deepEqual(await noCandidateLinkRes.json(), { edges: [], unexpected: null });
    });

    it("rejects forged Paystack signatures and replayed Stripe timestamps with 401", async () => {
      const prevStripe = process.env.STRIPE_WEBHOOK_SECRET;
      const prevPaystack = process.env.PAYSTACK_SECRET_KEY;
      process.env.STRIPE_WEBHOOK_SECRET = "whsec_v5_test_secret";
      process.env.PAYSTACK_SECRET_KEY = "sk_v5_test_secret";

      try {
        const paystackBody = JSON.stringify({ event: "charge.success", data: { id: "evt_1" } });
        const forgedPaystackReq = new NextRequest("http://localhost:3000/api/billing/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-paystack-signature": "0000deadbeef",
          },
          body: paystackBody,
        });
        const forgedRes = await billingWebhookPost(forgedPaystackReq);
        assert.equal(forgedRes.status, 401);

        const staleTimestamp = Math.floor(Date.now() / 1000) - 900; // 15 minutes old (> 300s tolerance)
        const stripeBody = JSON.stringify({
          id: "evt_replay_1",
          type: "checkout.session.completed",
          data: { object: { client_reference_id: "user_test_1" } },
        });
        const staleSig = createHmac("sha256", "whsec_v5_test_secret")
          .update(`${staleTimestamp}.${stripeBody}`)
          .digest("hex");

        const staleStripeReq = new NextRequest("http://localhost:3000/api/billing/webhook", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "stripe-signature": `t=${staleTimestamp},v1=${staleSig}`,
          },
          body: stripeBody,
        });
        const staleRes = await billingWebhookPost(staleStripeReq);
        assert.equal(staleRes.status, 401);
      } finally {
        if (prevStripe === undefined) delete process.env.STRIPE_WEBHOOK_SECRET;
        else process.env.STRIPE_WEBHOOK_SECRET = prevStripe;
        if (prevPaystack === undefined) delete process.env.PAYSTACK_SECRET_KEY;
        else process.env.PAYSTACK_SECRET_KEY = prevPaystack;
      }
    });
  });
});
