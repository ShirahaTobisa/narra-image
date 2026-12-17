import "server-only";

export const PUBLIC_OAUTH_PROVIDER = "discord";
export const LINUXDO_CLOSED_MESSAGE = "本站不支持 LinuxDo 登录，请用 Discord 或邮箱密码登录";
export const INVITE_CLAIM_CLOSED_MESSAGE = "邀请码不开放自助领取，请向管理员索取";
export const DISCORD_GUILD_UNAVAILABLE_MESSAGE = "Discord 群成员验证暂未配置，请联系管理员";

/** 后台支持逗号、空格、换行分隔的服务器 ID。 */
export function parseDiscordGuildIds(value: string | null | undefined) {
  return [...new Set((value ?? "").split(/[\s,，、]+/).filter(Boolean))];
}
