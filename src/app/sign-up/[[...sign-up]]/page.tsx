import { SignUp } from "@clerk/nextjs";
import { AuthLayout } from "@/features/auth/components/auth-layout";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign Up | Minutes IDE",
  description: "Create an account on Minutes AI Virtual IDE to build full-stack apps with autonomous agents.",
};

export default function SignUpPage() {
  return (
    <AuthLayout>
      <SignUp
        routing="path"
        path="/sign-up"
        signInUrl="/sign-in"
        appearance={{
          elements: {
            rootBox: "w-full",
            card: "bg-[#0e0e11] border border-[#222226] shadow-2xl rounded-xl text-[#e5e2e3] p-6",
            headerTitle: "text-xl font-bold font-headline-md text-[#ffd700] tracking-wide",
            headerSubtitle: "text-xs text-[#a1a1aa] font-body-md",
            socialButtonsBlockButton: "bg-[#18181c] border border-[#27272c] hover:bg-[#27272c] text-[#e5e2e3] font-mono text-xs rounded-lg transition-all",
            socialButtonsBlockButtonText: "font-mono text-xs text-[#e5e2e3]",
            dividerLine: "bg-[#222226]",
            dividerText: "text-[11px] text-[#71717a] font-mono",
            formFieldLabel: "text-xs font-mono text-[#d4d4d8]",
            formFieldInput: "bg-[#18181c] border border-[#27272c] text-[#e5e2e3] font-mono text-xs focus:border-[#ffd700] focus:ring-1 focus:ring-[#ffd700]/30 rounded-lg transition-all",
            formButtonPrimary: "bg-[#ffd700] hover:bg-[#ffe16d] text-[#131314] font-bold font-mono text-xs rounded-lg shadow-lg transition-all py-2.5 cursor-pointer",
            footerActionText: "text-xs text-[#a1a1aa] font-sans",
            footerActionLink: "text-xs text-[#ffd700] hover:underline font-semibold",
            identityPreviewText: "text-xs text-[#e5e2e3] font-mono",
            identityPreviewEditButton: "text-xs text-[#ffd700] hover:underline",
          },
        }}
      />
    </AuthLayout>
  );
}
