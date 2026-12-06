import { NextRequest, NextResponse } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { supabaseAdmin } from "@/lib/supabase/server";
import { invalidateSubscriptionCache } from "@/lib/security/entitlements";

export const dynamic = "force-dynamic";

const STRIPE_TOLERANCE_SECONDS = 300;
const PAYSTACK_AMOUNTS = {
  monthly: 49900,
  yearly: 399900,
};

function safeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  const bufA = Buffer.from(normA, "utf8");
  const bufB = Buffer.from(normB, "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function parseStripeSignatureHeader(header: string): { timestamp: number | null; v1: string[] } {
  let timestamp: number | null = null;
  const v1: string[] = [];

  for (const part of header.split(",")) {
    const [rawKey, ...rest] = part.split("=");
    const key = rawKey?.trim();
    const value = rest.join("=").trim();
    if (!key || !value) continue;
    if (key === "t") {
      const parsed = Number(value);
      timestamp = Number.isFinite(parsed) ? parsed : null;
    } else if (key === "v1") {
      v1.push(value);
    }
  }

  return { timestamp, v1 };
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const paystackSignature = req.headers.get("x-paystack-signature");
  const stripeSignature = req.headers.get("stripe-signature");

  const paystackSecret = process.env.PAYSTACK_SECRET_KEY;
  const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  let verified = false;
  let eventType = "";
  let eventId = "";
  let userId = "";
  let provider = "";
  let payload: any = null;

  // 1. Verify Paystack Webhook Signature (constant-time)
  if (paystackSignature && paystackSecret) {
    const expectedHash = createHmac("sha512", paystackSecret).update(rawBody).digest("hex");
    if (safeEqualHex(expectedHash, paystackSignature)) {
      verified = true;
      provider = "paystack";
      try {
        payload = JSON.parse(rawBody);
        eventType = String(payload?.event || "");
        const rawEventId =
          payload?.data?.id ||
          payload?.data?.reference ||
          createHmac("sha256", paystackSecret).update(rawBody).digest("hex").slice(0, 24);
        eventId = `pstk_${rawEventId}`;
        userId = String(payload?.data?.metadata?.userId || "");
      } catch {
        return NextResponse.json({ error: "Invalid Paystack JSON payload" }, { status: 400 });
      }
    }
  }

  // 2. Verify Stripe Webhook Signature (constant-time + 300s replay protection)
  if (!verified && stripeSignature && stripeWebhookSecret) {
    const { timestamp, v1 } = parseStripeSignatureHeader(stripeSignature);
    const nowSeconds = Math.floor(Date.now() / 1000);

    if (
      timestamp !== null &&
      v1.length > 0 &&
      Math.abs(nowSeconds - timestamp) <= STRIPE_TOLERANCE_SECONDS
    ) {
      const expectedSig = createHmac("sha256", stripeWebhookSecret)
        .update(`${timestamp}.${rawBody}`)
        .digest("hex");

      if (v1.some((candidateSig) => safeEqualHex(expectedSig, candidateSig))) {
        verified = true;
        provider = "stripe";
        try {
          payload = JSON.parse(rawBody);
          eventType = String(payload?.type || "");
          eventId = payload?.id ? `strp_${payload.id}` : "";
          const obj = payload?.data?.object;
          userId = String(obj?.client_reference_id || obj?.metadata?.userId || "");
        } catch {
          return NextResponse.json({ error: "Invalid Stripe JSON payload" }, { status: 400 });
        }
      }
    }
  }

  if (!verified || !payload || !eventType || !eventId) {
    return NextResponse.json(
      { error: "Invalid webhook signature or unconfigured webhook secret" },
      { status: 401 }
    );
  }

  // 3. Idempotency Check
  const { data: existingEvent, error: idempotencyErr } = await supabaseAdmin
    .from("billing_events")
    .select("provider_event_id")
    .eq("provider_event_id", eventId)
    .maybeSingle();

  if (idempotencyErr) {
    return NextResponse.json(
      { error: "Unable to verify event idempotency" },
      { status: 500 }
    );
  }

  if (existingEvent) {
    return NextResponse.json({ received: true, note: "Event already processed" });
  }

  const obj = payload?.data?.object || payload?.data || {};
  const customerId =
    payload?.data?.customer?.customer_code ||
    (typeof obj?.customer === "string" ? obj.customer : null) ||
    null;
  const subscriptionRef =
    payload?.data?.subscription_code ||
    (typeof obj?.subscription === "string" ? obj.subscription : null) ||
    (String(obj?.id || "").startsWith("sub_") ? String(obj.id) : null);

  // Resolve userId via existing subscription mapping if absent on lifecycle event
  let targetUserId = userId;
  if (!targetUserId && (subscriptionRef || customerId)) {
    const query = supabaseAdmin.from("subscriptions").select("user_id");
    const { data: matchedSub } = subscriptionRef
      ? await query.eq("provider_subscription_id", subscriptionRef).maybeSingle()
      : await query.eq("provider_customer_id", customerId).maybeSingle();
    if (matchedSub?.user_id) {
      targetUserId = matchedSub.user_id;
    }
  }

  // 4. Classify Lifecycle Event
  const stripeSubStatus = String(obj?.status || "").toLowerCase();
  const isSuccessEvent =
    eventType === "charge.success" ||
    eventType === "subscription.create" ||
    eventType === "checkout.session.completed" ||
    eventType === "invoice.paid" ||
    eventType === "customer.subscription.created" ||
    (eventType === "customer.subscription.updated" &&
      (stripeSubStatus === "active" || stripeSubStatus === "trialing"));

  const isDowngradeEvent =
    eventType === "subscription.disable" ||
    eventType === "subscription.not_renew" ||
    eventType === "customer.subscription.deleted" ||
    eventType === "invoice.payment_failed" ||
    (eventType === "customer.subscription.updated" &&
      ["canceled", "unpaid", "past_due", "incomplete_expired"].includes(stripeSubStatus));

  if (isSuccessEvent && targetUserId) {
    // Validate Paystack charge status & paid amount against billing cycle
    const cycle =
      String(payload?.data?.metadata?.cycle || obj?.metadata?.cycle || "yearly") === "monthly"
        ? "monthly"
        : "yearly";

    if (provider === "paystack" && eventType === "charge.success") {
      const chargeStatus = String(payload?.data?.status || "").toLowerCase();
      const paidAmount = Number(payload?.data?.amount || 0);
      const expectedMin = PAYSTACK_AMOUNTS[cycle];

      if (chargeStatus !== "success" || !Number.isFinite(paidAmount) || paidAmount < expectedMin) {
        return NextResponse.json(
          { error: "Paystack charge amount or status failed validation" },
          { status: 400 }
        );
      }
    }

    const fallbackDays = cycle === "monthly" ? 31 : 366;
    const providerPeriodEnd =
      typeof obj?.current_period_end === "number"
        ? new Date(obj.current_period_end * 1000).toISOString()
        : new Date(Date.now() + fallbackDays * 24 * 60 * 60 * 1000).toISOString();

    const { error: profileUpdateErr } = await supabaseAdmin
      .from("profiles")
      .update({
        plan: "pro",
        updated_at: new Date().toISOString(),
      })
      .eq("id", targetUserId);

    if (profileUpdateErr) {
      return NextResponse.json({ error: "Failed to upgrade profile" }, { status: 500 });
    }

    const { error: subUpsertErr } = await supabaseAdmin.from("subscriptions").upsert({
      user_id: targetUserId,
      provider,
      provider_customer_id: customerId,
      provider_subscription_id: subscriptionRef || eventId,
      plan: "pro",
      status: stripeSubStatus === "trialing" ? "trialing" : "active",
      current_period_end: providerPeriodEnd,
      updated_at: new Date().toISOString(),
    });

    if (subUpsertErr) {
      return NextResponse.json({ error: "Failed to persist subscription" }, { status: 500 });
    }

    invalidateSubscriptionCache(targetUserId);
  } else if (isDowngradeEvent && targetUserId) {
    const { error: profileDowngradeErr } = await supabaseAdmin
      .from("profiles")
      .update({
        plan: "free",
        updated_at: new Date().toISOString(),
      })
      .eq("id", targetUserId);

    if (profileDowngradeErr) {
      return NextResponse.json({ error: "Failed to downgrade profile" }, { status: 500 });
    }

    const nextStatus =
      eventType === "invoice.payment_failed" ? "past_due" : stripeSubStatus || "canceled";

    const { error: subUpdateErr } = await supabaseAdmin
      .from("subscriptions")
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", targetUserId);

    if (subUpdateErr) {
      return NextResponse.json({ error: "Failed to update subscription status" }, { status: 500 });
    }

    invalidateSubscriptionCache(targetUserId);
  }

  // 5. Record Billing Event ONLY after state transitions succeeded
  const { error: eventInsertErr } = await supabaseAdmin.from("billing_events").insert({
    provider_event_id: eventId,
    provider,
    event_type: eventType,
    payload,
    processed_at: new Date().toISOString(),
  });

  if (eventInsertErr) {
    return NextResponse.json({ error: "Failed to record billing event" }, { status: 500 });
  }

  return NextResponse.json({ received: true });
}
