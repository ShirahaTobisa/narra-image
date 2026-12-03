"use client";

/* eslint-disable @next/next/no-img-element */
import Link from "next/link";

import type { GenerationItem } from "@/components/create/types";
import { cn } from "@/lib/utils";

import { VIDEO_HISTORY_TIME_FORMATTER, VIDEO_STATUS_LABELS } from "../constants";

type VideoHistoryRailProps = {
  generations: GenerationItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function VideoHistoryRail({ generations, selectedId, onSelect }: VideoHistoryRailProps) {
  return (
    <section id="video-history" aria-labelledby="video-history-title" className="shrink-0 border-t border-[var(--line)]/60 bg-[var(--surface)]/82 px-4 py-3 backdrop-blur-md">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id="video-history-title" className="text-sm font-semibold text-[var(--ink)]">我的视频</h2>
        <Link href="/works#my-videos" className="text-xs font-medium text-[var(--accent)] hover:underline">查看视频作品</Link>
      </div>
      <p className="mb-3 text-xs text-[var(--ink-soft)]">任务会保存在当前账号，重新登录后可回来查看。成片可用 3 天，请及时下载。</p>
      <div className="premium-scrollbar flex gap-3 overflow-x-auto pb-1">
        {generations.length === 0 && <p className="py-4 text-xs text-[var(--ink-soft)]/70">还没有视频记录，生成后会显示在这里。</p>}
        {generations.map((generation) => {
          const video = generation.videos?.[0];
          return (
            <button
              key={generation.id}
              type="button"
              onClick={() => onSelect(generation.id)}
              title={generation.prompt}
              aria-pressed={generation.id === selectedId}
              className={cn("flex w-64 shrink-0 overflow-hidden rounded-lg border-2 bg-[var(--paper)]/65 text-left transition",
                generation.id === selectedId ? "border-[var(--accent)]" : "border-transparent hover:border-[var(--line)]")}
            >
              <span className="w-20 shrink-0 bg-[var(--surface-strong)]">
                {video?.posterUrl ? (
                  <img src={video.posterUrl} alt="" className="size-full object-cover" loading="lazy" />
                ) : video ? (
                  <video src={video.url} muted playsInline preload="metadata" className="size-full object-cover" />
                ) : null}
              </span>
              <span className="min-w-0 flex-1 px-3 py-2">
                <span className="line-clamp-2 text-xs font-medium text-[var(--ink)]">{generation.prompt}</span>
                <time dateTime={generation.createdAt} className="mt-1 block text-[11px] text-[var(--ink-soft)]">{VIDEO_HISTORY_TIME_FORMATTER.format(new Date(generation.createdAt))} UTC+9</time>
                <span className={cn("mt-1 block text-[11px]", {
                  "text-amber-700": generation.status === "pending",
                  "text-emerald-700": generation.status === "succeeded",
                  "text-rose-700": generation.status === "failed",
                })}>{VIDEO_STATUS_LABELS[generation.status]}</span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
