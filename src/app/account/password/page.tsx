import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { ChangePasswordForm } from "@/components/account/change-password-form";

export const metadata: Metadata = {
  title: "更改密碼",
};

export default async function AccountPasswordPage() {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/login?callbackUrl=${encodeURIComponent("/account/password")}`);
  }
  return (
    <div className="px-4 py-16 sm:px-6">
      <ChangePasswordForm email={session.user.email ?? ""} />
    </div>
  );
}
