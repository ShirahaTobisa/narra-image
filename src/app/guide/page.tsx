import Link from "next/link";
import { BookOpen, Clock, Code2, Palette, ShieldAlert, Sparkles, WandSparkles } from "lucide-react";

import { SiteHeader } from "@/components/marketing/site-header";
import { serializeUser } from "@/lib/prisma-mappers";
import { CURATED_PIXAI_STYLE_PRESETS } from "@/lib/pixai-client-loras";
import { getCurrentUserRecord } from "@/lib/server/current-user";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "使用指南 — Narra Image",
  description: "Narra Image 创作台、PixAI tsubaki-3-flash 原生 2K 与 LoRA 玩法、作品保存及开发者 API 使用说明。",
};

export default async function GuidePage() {
  const user = await getCurrentUserRecord();

  return (
    <main className="min-h-screen bg-[var(--surface)] pb-20">
      <SiteHeader activeHref="/guide" currentUser={user ? serializeUser(user) : null} />

      <section className="mx-auto w-full max-w-5xl px-4 pt-8 sm:px-6 lg:px-8">
        {/* Hero */}
        <div className="rounded-3xl border border-[var(--line)] bg-[var(--paper-warm)]/80 p-7 shadow-[0_18px_45px_rgba(84,52,29,0.04)] backdrop-blur-xl sm:p-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent)]/10 px-3 py-1 text-xs font-semibold tracking-wider text-[var(--accent)]">
            <BookOpen className="size-3.5" />
            USER GUIDE
          </span>
          <h1 className="mt-4 font-serif text-3xl font-bold tracking-tight text-[var(--ink)] sm:text-4xl">
            Narra Image 使用指南
          </h1>
          <p className="mt-3 max-w-3xl text-sm leading-relaxed text-[var(--ink-soft)] sm:text-base">
            面向全体社区成员的快速上手手册：涵盖每日积分获取、各模型定位与每日限额、
            <strong>PixAI <code className="rounded bg-[var(--surface-strong)] px-1.5 py-0.5 font-mono text-xs">tsubaki-3-flash</code> / <code className="rounded bg-[var(--surface-strong)] px-1.5 py-0.5 font-mono text-xs">tsubaki-3-pro</code> 原生 2K 二次元出图与 LoRA 挂载</strong>、限时存图下载以及外部 API 接入。
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href={user ? "/create" : "/login"}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--ink)] px-5 py-2.5 text-sm font-semibold text-[var(--on-ink)] shadow-sm transition hover:bg-[var(--accent)]"
            >
              <WandSparkles className="size-4" />
              <span>前往创作台</span>
            </Link>
            <Link
              href="/prompts"
              className="inline-flex items-center gap-2 rounded-2xl border border-[var(--line)] bg-[var(--paper)] px-5 py-2.5 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Sparkles className="size-4" />
              <span>浏览灵感提示词库</span>
            </Link>
          </div>
        </div>

        <div className="mt-8 space-y-6">
          {/* 1. 登录与积分 */}
          <article className="rounded-3xl border border-[var(--line)] bg-[var(--paper)]/90 p-6 shadow-sm sm:p-8">
            <h2 className="font-serif text-xl font-bold text-[var(--ink)] sm:text-2xl">
              一、账号登录与积分获取
            </h2>
            <ul className="mt-4 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-[var(--ink-soft)]">
              <li>
                <strong className="text-[var(--ink)]">登录方式：</strong>
                加入指定社区 Discord 服务器后可以直接用 Discord 登录；没有 Discord 的，用管理员给的邀请码注册邮箱账号，之后用邮箱和密码登录。
              </li>
              <li>
                <strong className="text-[var(--ink)]">每日签到与兑换码：</strong>
                点击导航栏右上角的「签到」按钮每日领取免费积分；活动兑换码可在右上角头像 →「个人设置」底部输入兑换。
              </li>
              <li>
                <strong className="text-[var(--ink)]">失败自动退费：</strong>
                任务若因上游波动或超时未成功出图，系统自动原路退还已扣积分与模型每日名额。
              </li>
            </ul>
          </article>

          {/* 2. 模型对比表 */}
          <article className="rounded-3xl border border-[var(--line)] bg-[var(--paper)]/90 p-6 shadow-sm sm:p-8">
            <h2 className="font-serif text-xl font-bold text-[var(--ink)] sm:text-2xl">
              二、站内模型计费与每日限额（日本时间 00:00 / 北京时间 23:00 重置）
            </h2>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[640px] border-collapse text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[var(--ink)]">
                    <th className="py-3 pr-4 font-semibold">模型</th>
                    <th className="py-3 pr-4 font-semibold">擅长方向</th>
                    <th className="py-3 pr-4 font-semibold">积分消耗</th>
                    <th className="py-3 pr-4 font-semibold">每日名额</th>
                    <th className="py-3 font-semibold">规格上限</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]/60 text-[var(--ink-soft)]">
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--ink)]">gpt-image-2 / 2.6</td>
                    <td className="py-3.5 pr-4">自然语言理解、写实摄影、海报排版、多轮改图（2.6 支持文生 GIF）</td>
                    <td className="py-3.5 pr-4">5 积分 / 张</td>
                    <td className="py-3.5 pr-4">按积分与常规限频使用</td>
                    <td className="py-3.5">文生图 1~4 张；图生图最多 16 张参考图</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--accent)]">tsubaki-3-flash</td>
                    <td className="py-3.5 pr-4">8 步极速二次元试稿，原生 2K 直出，支持 Tsubaki.3 LoRA 挂载（无需负向词）</td>
                    <td className="py-3.5 pr-4">每张 8 积分（每张参考图 +2）</td>
                    <td className="py-3.5 pr-4">PixAI 共享池：全站 4500 积分 / 每人 90 积分</td>
                    <td className="py-3.5">单次 1 张（图生图最多 4 张参考图）</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--accent)]">wai-illustrious</td>
                    <td className="py-3.5 pr-4">WAI Illustrious SDXL 二次元同人底座，兼容海量 SDXL LoRA + 负向词</td>
                    <td className="py-3.5 pr-4">每张 10 积分（每张参考图 +2）</td>
                    <td className="py-3.5 pr-4">PixAI 共享池：全站 4500 积分 / 每人 90 积分</td>
                    <td className="py-3.5">单次 1 张（SDXL 1MP 黄金画幅）</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--accent)]">tsubaki-3-pro</td>
                    <td className="py-3.5 pr-4">28 步旗舰精绘二次元立绘 / CG，原生 2K 直出，支持 LoRA + 负向提示词</td>
                    <td className="py-3.5 pr-4">每张 18 积分（每张参考图 +4）</td>
                    <td className="py-3.5 pr-4">PixAI 共享池：全站 4500 积分 / 每人 90 积分</td>
                    <td className="py-3.5">单次 1 张（图生图最多 4 张参考图）</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--accent)]">tsubaki-3-ultra</td>
                    <td className="py-3.5 pr-4">50 步超清终极精修，细节密度拉满，原生 2K 直出，支持 LoRA + 负向提示词</td>
                    <td className="py-3.5 pr-4">每张 28 积分（每张参考图 +5）</td>
                    <td className="py-3.5 pr-4">PixAI 共享池：全站 4500 积分 / 每人 90 积分</td>
                    <td className="py-3.5">单次 1 张（图生图最多 4 张参考图）</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--ink)]">seedream-5-5</td>
                    <td className="py-3.5 pr-4">东方美学、中文语义、影视感细腻人像</td>
                    <td className="py-3.5 pr-4">按渠道基础积分</td>
                    <td className="py-3.5 pr-4">全站 10 次 / 每人 1 次</td>
                    <td className="py-3.5">固定 1K，单次 1 张，最多 1 张参考图</td>
                  </tr>
                  <tr>
                    <td className="py-3.5 pr-4 font-mono font-semibold text-[var(--ink)]">h3（视频页）</td>
                    <td className="py-3.5 pr-4">文生视频 / 首帧图生视频（4s / 6s / 8s）</td>
                    <td className="py-3.5 pr-4">按视频渠道积分</td>
                    <td className="py-3.5 pr-4">全站 10 次 / 每人 1 次</td>
                    <td className="py-3.5">单次 1 条，最长边不超过 1440px</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </article>

          {/* 3. PixAI Tsubaki.3 双档指南 */}
          <article className="rounded-3xl border border-[var(--accent)]/35 bg-[var(--paper)]/95 p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-2 text-[var(--accent)]">
              <Palette className="size-5" />
              <h2 className="font-serif text-xl font-bold text-[var(--ink)] sm:text-2xl">
                三、PixAI <code className="font-mono text-lg text-[var(--accent)]">Tsubaki.3（Flash / Pro / Ultra）&amp; WAI Illustrious</code> 共享积分池与 LoRA 玩法
              </h2>
            </div>

            <div className="mt-4 space-y-4 text-sm leading-relaxed text-[var(--ink-soft)]">
              <div>
                <h3 className="font-semibold text-[var(--ink)]">1. 全系列共享每日总积分池（不单独卡单模型次数）</h3>
                <p className="mt-1">
                  PixAI 四款模型共享每日公益积分池（全站每天 <strong>4500 积分</strong>、每人每天 <strong>90 积分</strong>，自由按需分配）：推荐先用{" "}
                  <code className="font-mono text-xs">tsubaki-3-flash</code>（8 积分）极速试构图，想玩海量 SDXL 同人角色/画师 LoRA 选{" "}
                  <code className="font-mono text-xs">wai-illustrious</code>（10 积分 · 推荐 832x1216 竖图），追求原生 2K 精绘选{" "}
                  <code className="font-mono text-xs">tsubaki-3-pro</code>（18 积分 · 28 步）或顶配{" "}
                  <code className="font-mono text-xs">tsubaki-3-ultra</code>（28 积分 · 50 步精修）！切换模型时，站内「一键画风」与「搜 PixAI LoRA 库」会自动匹配对应底座（MMDIT26B / SDXL）。
                </p>
              </div>

              <div>
                <h3 className="font-semibold text-[var(--ink)]">2. 零门槛用上社区 LoRA（三种方式）</h3>
                <ul className="mt-1.5 list-disc space-y-1.5 pl-5">
                  <li>
                    <strong className="text-[var(--ink)]">点「一键画风」胶囊：</strong>
                    创作台输入框上方直接内置 6 套严选画风，点一下自动注入，再点取消。
                  </li>
                  <li>
                    <strong className="text-[var(--ink)]">点「搜 PixAI LoRA 库」站内直连检索：</strong>
                    由您的浏览器直接访问 PixAI 官方市场（已自动过滤掉所有不兼容的旧版 SDXL/1.5 LoRA），支持按画风/角色/服饰筛选或搜英文/日文角色名，点卡片即插入，也支持直接粘贴 <code className="font-mono text-xs">https://pixai.art/model/...</code> 链接自动转码。
                  </li>
                  <li>
                    <strong className="text-[var(--ink)]">手动语法（外部 API / 酒馆通用）：</strong>
                    在提示词任意位置写 <code className="rounded bg-[var(--surface-strong)] px-1.5 py-0.5 font-mono text-xs">&lt;lora:版本ID或链接:权重&gt;</code>，网关会自动剥离标签并补齐该 LoRA 的官方触发词。
                  </li>
                </ul>
              </div>

              <div className="grid gap-2.5 pt-1 sm:grid-cols-2">
                {CURATED_PIXAI_STYLE_PRESETS.map((preset) => {
                  const tagText = preset.tags.map((t) => `<lora:${t.versionId}:${t.weight}>`).join(" ");
                  return (
                    <div key={preset.id} className="rounded-2xl border border-[var(--line)] bg-[var(--paper-warm)]/60 p-3.5">
                      <div className="text-xs font-bold text-[var(--ink)]">{preset.label}</div>
                      <p className="mt-0.5 text-xs text-[var(--ink-soft)]">{preset.hint}</p>
                      <code className="mt-2 block break-all rounded-lg bg-[var(--surface)] px-2 py-1 font-mono text-[11px] text-[var(--accent)] select-all">
                        {tagText}
                      </code>
                    </div>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-amber-300/60 bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Clock className="size-3.5 shrink-0" />
                  使用必知（参考图互斥与出图耗时）：
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  <li>
                    <strong>参考图与 LoRA 互斥：</strong>上传参考图（图生图模式）时，上游引擎会锁定原图画风与人设，提示词中的 <code className="font-mono">&lt;lora:...&gt;</code> 会被自动忽略；需要使用 LoRA 请切回「文生图」。
                  </li>
                  <li>
                    <strong>排队与冷加载耗时：</strong>常规出图约 <strong>10 ~ 20 秒</strong>；挂载冷门角色 LoRA（推理节点需现场拉取权重）或遇晚高峰队列时可能需要 <strong>30 ~ 60 秒</strong>，请耐心等待无需重复点击发送。
                  </li>
                </ul>
              </div>
            </div>
          </article>

          {/* 4. 存储时效与广场投稿 */}
          <article className="rounded-3xl border border-[var(--line)] bg-[var(--paper)]/90 p-6 shadow-sm sm:p-8">
            <h2 className="font-serif text-xl font-bold text-[var(--ink)] sm:text-2xl">
              四、图片保存有效期与社区广场投稿（必读！）
            </h2>
            <ul className="mt-4 list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-[var(--ink-soft)]">
              <li>
                <strong className="text-[var(--ink)]">普通图片保留 1 小时，视频保留 3 天：</strong>
                为减轻公益服务器存储压力，生成的图片 <strong>1 小时后会自动清理</strong>，出图后请第一时间点击下载按钮保存到本地！
              </li>
              <li>
                <strong className="text-[var(--ink)]">投稿到首页「社区精选」永久展示：</strong>
                先将满意的图片下载到本地，再前往顶部「作品」（<code className="font-mono text-xs">/works</code>）页点击右上角<strong>「上传到广场」</strong>（不花积分，支持自由选择是否公开提示词与个人昵称），管理员审核通过后即可在首页永久保留展示。
              </li>
            </ul>
          </article>

          {/* 5. 外部 API 与限流安全 */}
          <article className="rounded-3xl border border-[var(--line)] bg-[var(--paper)]/90 p-6 shadow-sm sm:p-8">
            <div className="flex items-center gap-2">
              <Code2 className="size-5 text-[var(--accent)]" />
              <h2 className="font-serif text-xl font-bold text-[var(--ink)] sm:text-2xl">
                五、开发者 API 调用与公平使用规则
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              站点开启 API 时，可在顶部「API」页创建 <code className="font-mono text-xs">narra_sk_...</code> 密钥，使用 OpenAI 兼容端点{" "}
              <code className="rounded bg-[var(--surface-strong)] px-1.5 py-0.5 font-mono text-xs">https://draw.aliya.moe/v1</code>{" "}
              调用 <code className="font-mono text-xs">/v1/images/generations</code>、<code className="font-mono text-xs">/v1/images/edits</code> 或{" "}
              <code className="font-mono text-xs">/v1/chat/completions</code>。
            </p>
            <pre className="mt-3 overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 font-mono text-xs leading-relaxed text-[var(--ink)]">
{`curl -X POST "https://draw.aliya.moe/v1/images/generations" \\
  -H "Authorization: Bearer narra_sk_你的密钥" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "tsubaki-3-flash",
    "prompt": "1girl, silver hair, starry night balcony <lora:2074026499546343094:0.55>",
    "size": "1152x1744",
    "n": 1
  }'`}
            </pre>

            <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50/80 p-4 text-xs leading-relaxed text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <div>
                <p className="font-semibold">限频与内容安全红线：</p>
                <p className="mt-1">
                  每个账号滚动 60 秒内最多提交生成 <strong>5 张图片</strong>（网页端同时最多 2 个进行中任务、每分钟最多 5 次请求）。严禁生成未成年人色情/擦边、现实人物伪造、血腥暴力或政治违法内容：
                  <strong>24 小时内被拦截满 3 次自动暂停提交 24 小时，连续被拦截满 5 次自动永久封禁账号。</strong>
                </p>
              </div>
            </div>
          </article>
        </div>
      </section>
    </main>
  );
}
