import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthForm } from "@/components/marketing/auth-form";
import { AuthShell } from "@/components/marketing/auth-shell";
import { getEnabledOAuthProviders } from "@/lib/auth/oauth-config";
import { getPublicTurnstileConfig } from "@/lib/auth/turnstile";
import { fromPrismaRole } from "@/lib/prisma-mappers";
import { getCurrentUserRecord } from "@/lib/server/current-user";
import { getAuthCover } from "@/lib/server/auth-cover";

export const dynamic = "force-dynamic";

type RegisterPageProps = {
  searchParams?: Promise<{
    error?: string;
    inviteCode?: string;
  }>;
};

export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const user = await getCurrentUserRecord();
  if (user) {
    redirect(fromPrismaRole(user.role) === "admin" ? "/admin" : "/create");
  }

  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const initialInviteCode =
    typeof resolvedSearchParams?.inviteCode === "string"
      ? resolvedSearchParams.inviteCode
      : "";
  const oauthError =
    typeof resolvedSearchParams?.error === "string"
      ? resolvedSearchParams.error
      : null;

  const [oauthProviders, turnstile, coverProps] = await Promise.all([
    getEnabledOAuthProviders(),
    getPublicTurnstileConfig(),
    getAuthCover(),
  ]);

  return (
    <AuthShell
      eyebrow="Join Narra"
      title="First in line."
      description="用管理员给你的邀请码注册，一个邀请码只能注册一个账号，注册成功送 500 积分。"
      {...coverProps}
      coverCaption="Welcome Aboard"
      footnote={
        <span className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
          <span>已经有账号？</span>
          <Link href="/login" className="font-medium text-[var(--accent)]">
            直接登录
          </Link>
        </span>
      }
    >
      <AuthForm
        mode="register"
        initialInviteCode={initialInviteCode}
        oauthProviders={oauthProviders}
        oauthError={oauthError}
        turnstile={{
          isEnabled: turnstile.isEnabled,
          siteKey: turnstile.siteKey,
          protectLogin: turnstile.protectLogin,
          protectRegister: turnstile.protectRegister,
        }}
      />
    </AuthShell>
  );
}
