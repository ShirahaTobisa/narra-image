import { redirect } from "next/navigation";
import Link from "next/link";

import { db } from "@/lib/db";
import { SiteHeader } from "@/components/marketing/site-header";
import { MyWorksBoard } from "@/components/works/my-works-board";
import { GalleryUploadForm } from "@/components/works/gallery-upload-form";
import { VideoWorksSection } from "@/components/works/video-works-section";
import { serializeUser } from "@/lib/prisma-mappers";
import { getCurrentUserRecord } from "@/lib/server/current-user";
import { getUserWorksCounts, listUserWorksPage } from "@/lib/server/works";
import { presentGeneratedVideo } from "@/lib/storage/h3-video";

export const dynamic = "force-dynamic";

export default async function WorksPage() {
  const user = await getCurrentUserRecord();
  if (!user) {
    redirect("/login");
  }

  const [initialPage, counts, myVideos] = await Promise.all([
    listUserWorksPage({ userId: user.id, limit: 24 }),
    getUserWorksCounts(user.id),
    db.generatedVideo.findMany({
      where: { job: { userId: user.id } },
      select: { id: true, posterUrl: true, showcaseStatus: true, url: true, job: { select: { model: true } } },
      orderBy: { createdAt: "desc" },
      take: 48,
    }),
  ]);
  const currentUser = serializeUser(user);

  return (
    <main className="pb-20">
      <SiteHeader currentUser={currentUser} />

      <section className="works-surface mx-auto grid max-w-[96rem] gap-6 px-5 pb-12 pt-8 md:px-8">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-full border border-[var(--line)] bg-[var(--paper-warm)] text-[var(--accent)] shadow-[0_12px_30px_rgba(94,58,33,0.08)]">
                画
              </span>
              <div>
                <p className="text-xs font-semibold uppercase text-[var(--accent)]">
                  Works
                </p>
                <h1 className="text-3xl font-semibold tracking-tight text-[var(--ink)] md:text-4xl">
                  作品
                </h1>
              </div>
            </div>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--ink-soft)]">
              生成的图片只保留 1 小时，请及时下载。
            </p>
          </div>

          <div className="flex flex-col gap-3 lg:items-end">
            <div className="grid grid-cols-3 gap-2 text-center sm:gap-3">
              {[
                ["全部作品", counts.total],
                ["待审核", counts.pending],
                ["已精选", counts.featured],
              ].map(([label, value]) => (
                <div key={label} className="studio-card min-w-24 px-3 py-3">
                  <p className="text-xs text-[var(--ink-soft)]">{label}</p>
                  <p className="mt-1.5 text-xl font-semibold text-[var(--ink)] md:text-2xl">
                    {value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        <GalleryUploadForm nickname={user.nickname} />

        <MyWorksBoard
          counts={counts}
          initialItems={initialPage.items}
          initialHasMore={initialPage.hasMore}
          initialCursor={initialPage.nextCursor}
        />

        <section id="my-videos" className="mt-10 scroll-mt-24" aria-labelledby="my-videos-title">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
            <h2 id="my-videos-title" className="text-2xl font-semibold text-[var(--ink)]">我的视频</h2>
            <Link href="/video#video-history" className="text-sm font-medium text-[var(--accent)] hover:underline">查看生成记录与下载</Link>
          </div>
          <p className="mb-4 text-sm text-[var(--ink-soft)]">成片可用 3 天，请及时下载。排队中或失败的任务可在视频页查看。</p>
          <VideoWorksSection initialVideos={myVideos.map((video) => ({ id: video.id, showcaseStatus: video.showcaseStatus, ...presentGeneratedVideo(video, video.job.model) }))} />
        </section>
      </section>
    </main>
  );
}
