"use client";

import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import { useIsClerkAvailable } from "@/components/auth/ClerkAvailabilityContext";

export default function SignUpPage() {
  const isClerkAvailable = useIsClerkAvailable();

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-4 bg-[#0E1411]">
      <div className="mb-6 text-center">
        <span className="text-[12px] font-bold tracking-wider text-[#FFC857] uppercase block mb-1">
          Deep Roots
        </span>
        <h1 className="text-[24px] font-extrabold text-[#EAF1EC]">
          Create Your Account
        </h1>
        <p className="text-[13px] text-[#9AAAA0] mt-1">
          Save your discoveries and explore knowledge connections
        </p>
      </div>

      {isClerkAvailable ? (
        <SignUp
          appearance={{
            elements: {
              rootBox: "w-full max-w-sm",
              card: "bg-[#151D18] border border-[#2A372F] shadow-2xl rounded-[20px]",
              headerTitle: "text-[#EAF1EC] font-bold text-[18px]",
              headerSubtitle: "text-[#9AAAA0] text-[13px]",
              socialButtonsBlockButton: "bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] hover:bg-[#2A372F]",
              formButtonPrimary: "bg-[#FFC857] text-[#0E1411] font-bold hover:bg-[#E5B040]",
              formFieldInput: "bg-[#0E1411] border-[#2A372F] text-[#EAF1EC]",
              formFieldLabel: "text-[#9AAAA0]",
              footerActionLink: "text-[#FFC857] hover:underline font-semibold",
            },
          }}
        />
      ) : (
        <div className="w-full max-w-sm p-6 rounded-[20px] bg-[#151D18] border border-[#2A372F] text-center space-y-4">
          <p className="text-[14px] text-[#EAF1EC] font-semibold">
            Account sign-up is not yet configured on this deployment.
          </p>
          <p className="text-[12px] text-[#9AAAA0] leading-relaxed">
            Configure <code className="text-[#FFC857]">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
            <code className="text-[#FFC857]">CLERK_SECRET_KEY</code> in Vercel Environment Variables to enable cloud accounts. You can still explore locally right now.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <Link
              href="/"
              className="w-full h-11 rounded-btn bg-[#FFC857] text-[#0E1411] font-bold text-[14px] flex items-center justify-center"
            >
              Continue Exploring
            </Link>
            <Link
              href="/try"
              className="w-full h-11 rounded-btn bg-[#1D2822] border border-[#2A372F] text-[#EAF1EC] font-semibold text-[13px] flex items-center justify-center"
            >
              Try a Guest Scan
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
