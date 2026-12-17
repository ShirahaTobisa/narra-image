import type { ReactNode } from "react";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ providers: vi.fn(), turnstile: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { inviteBatch: { findMany: async () => [] } } }));
vi.mock("@/lib/server/current-user", () => ({ getCurrentUserRecord: async () => null }));
vi.mock("@/lib/server/auth-cover", () => ({ getAuthCover: async () => ({}) }));
vi.mock("@/lib/auth/oauth-config", () => ({ getEnabledOAuthProviders: mocks.providers }));
vi.mock("@/lib/auth/turnstile", () => ({ getPublicTurnstileConfig: mocks.turnstile }));
vi.mock("@/components/marketing/auth-shell", () => ({ AuthShell: ({ children, footnote }: { children: ReactNode; footnote: ReactNode }) => <main>{children}{footnote}</main> }));
vi.mock("@/components/auth/turnstile-widget", () => ({ TurnstileWidget: () => null }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => { throw new Error(`redirect:${path}`); },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import LoginPage from "@/app/login/page";
import RegisterPage from "@/app/register/page";
import InviteClaimPage from "@/app/invite-claim/page";

describe("登录和注册页面", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.providers.mockResolvedValue([{ type: "discord", displayName: "Discord", inviteExempt: true }]);
    mocks.turnstile.mockResolvedValue({ isEnabled: true, siteKey: "test-key", protectLogin: true, protectRegister: true });
  });

  it("登录页同时有邮箱密码和 Discord，并给出邀请码注册入口", async () => {
    render(await LoginPage({}));
    expect(screen.getByLabelText("邮箱")).toBeInTheDocument();
    expect(screen.getByLabelText("密码")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /使用 Discord 登录/ })).toHaveAttribute("href", "/api/auth/oauth/discord");
    expect(screen.getByRole("link", { name: "使用邀请码注册" })).toHaveAttribute("href", "/register");
  });

  it("注册页带入链接里的邀请码", async () => {
    render(await RegisterPage({ searchParams: Promise.resolve({ inviteCode: "ABCD1234" }) }));
    expect(screen.getByLabelText("邀请码")).toHaveValue("ABCD1234");
  });

  it("公开领码页仍然关闭", async () => {
    await expect(InviteClaimPage()).rejects.toThrow("redirect:/login");
  });
});
