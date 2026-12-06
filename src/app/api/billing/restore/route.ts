import { NextRequest, NextResponse } from "next/server";
import { getServerUser, supabaseAdmin } from "@/lib/supabase/server";
import {
  invalidateSubscriptionCache,
  isSubscriptionActive,
} from "@/lib/security/entitlements";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const user = await getServerUser(req);

  if (!user || user.isAnonymous) {
    return NextResponse.json(
      { error: "Authentication required to restore purchases." },
      { status: 401 }
    );
  }

  try {
    const { data: subscription, error } = await supabaseAdmin
      .from("subscriptions")
      .select("*")
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { error: "Failed to verify subscription record", details: error.message },
        { status: 500 }
      );
    }

    if (isSubscriptionActive(subscription)) {
      const { error: profileErr } = await supabaseAdmin
        .from("profiles")
        .update({ plan: "pro", updated_at: new Date().toISOString() })
        .eq("id", user.id);

      if (profileErr) {
        return NextResponse.json(
          { error: "Failed to synchronize profile plan" },
          { status: 500 }
        );
      }

      invalidateSubscriptionCache(user.id);

      return NextResponse.json({
        restored: true,
        plan: "pro",
        status: subscription?.status || "active",
        currentPeriodEnd: subscription?.current_period_end || null,
      });
    }

    if (subscription) {
      // Ensure expired or canceled subscription does not leave profile stuck on pro
      const expiredByDate =
        subscription.current_period_end &&
        !Number.isNaN(Date.parse(subscription.current_period_end)) &&
        Date.parse(subscription.current_period_end) <= Date.now();

      if (expiredByDate && subscription.status === "active") {
        await supabaseAdmin
          .from("subscriptions")
          .update({ status: "expired", updated_at: new Date().toISOString() })
          .eq("user_id", user.id);
      }

      await supabaseAdmin
        .from("profiles")
        .update({ plan: "free", updated_at: new Date().toISOString() })
        .eq("id", user.id);

      invalidateSubscriptionCache(user.id);
    }

    return NextResponse.json({
      restored: false,
      plan: "free",
      status: subscription?.status || "none",
      message: subscription
        ? "Your previous subscription is no longer active."
        : "No active subscription found on file for this account.",
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: "Failed to check subscription status", details: err.message },
      { status: 500 }
    );
  }
}
