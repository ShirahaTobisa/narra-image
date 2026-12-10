"use client";

// 仅 DOM 生命周期属于聊天面板：返回聊天时重新测量、观察和绑定输入状态。
// 提示词、参考图、设置及任务仍由上层工作台持有。
import { ArrowDown } from "lucide-react";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";

import { Alert } from "@/components/ui/alert";

import { ChatStream } from "./chat-stream";
import { Composer } from "./composer";

// 离底部不到这个距离就算在底部：新内容自动跟到底，也不显示「回到底部」。
const NEAR_BOTTOM_PX = 80;

function distanceFromBottom(element: HTMLElement) {
  return element.scrollHeight - element.scrollTop - element.clientHeight;
}

type ChatPaneProps = {
  stream: Omit<ComponentProps<typeof ChatStream>, "ref" | "bottomInset">;
  composer: Omit<ComponentProps<typeof Composer>, "ref" | "shellRef" | "onCompositionStart" | "onCompositionEnd" | "isComposing" | "children">;
  focusRequest: number;
  history?: {
    conversationId: string | null;
    loading: boolean;
    loadingOlder: boolean;
    error: string | null;
    hasMore: boolean;
    onReload: () => Promise<void>;
    onLoadOlder: () => Promise<void>;
  };
  children?: ReactNode;
};

export function ChatPane({ stream, composer, focusRequest, history, children }: ChatPaneProps) {
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const composerShellRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isComposingRef = useRef(false);
  const [bottomInset, setBottomInset] = useState(0);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const hideStream = stream.generations.length === 0 && Boolean(history?.loading || history?.error);

  useEffect(() => {
    const element = scrollAreaRef.current;
    if (!element || typeof element.scrollTo !== "function") return;
    if (distanceFromBottom(element) < NEAR_BOTTOM_PX) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
  }, [stream.generations, composer.isPending, hideStream]);

  // 往上翻离开底部时显示「回到底部」。图片加载完会把内容撑高却不触发 scroll，所以也听 load（不冒泡，要在捕获阶段听）。
  useEffect(() => {
    const element = scrollAreaRef.current;
    if (!element) return;
    const update = () => setAwayFromBottom(distanceFromBottom(element) >= NEAR_BOTTOM_PX);
    update();
    element.addEventListener("scroll", update, { passive: true });
    element.addEventListener("load", update, true);
    return () => {
      element.removeEventListener("scroll", update);
      element.removeEventListener("load", update, true);
    };
  }, [stream.generations, hideStream]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 144)}px`;
  }, [composer.prompt]);

  useEffect(() => {
    const shell = composerShellRef.current;
    if (!shell) return;
    const updateBottomInset = () => {
      const next = Math.ceil(shell.getBoundingClientRect().height);
      setBottomInset((current) => current === next ? current : next);
    };
    updateBottomInset();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateBottomInset);
    observer?.observe(shell);
    window.addEventListener("resize", updateBottomInset);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateBottomInset);
    };
  }, []);

  useEffect(() => {
    if (focusRequest === 0) return;
    const frame = requestAnimationFrame(() => textareaRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [focusRequest]);

  return (
    <>
      {history?.conversationId && (history.hasMore || history.error || history.loading) && (
        <div className="relative z-10 shrink-0 space-y-2 border-b border-[var(--line)]/50 bg-[var(--paper-warm)]/70 px-4 py-3 text-center text-sm text-[var(--ink-soft)]">
          {history.error && (
            <Alert variant="error">
              {history.error}
              <button type="button" onClick={() => void history.onReload()} className="ml-3 font-semibold underline">重试加载</button>
            </Alert>
          )}
          {history.hasMore && (
            <button
              type="button"
              disabled={history.loading || history.loadingOlder}
              onClick={() => void history.onLoadOlder()}
              className="rounded-full border border-[var(--line)] bg-[var(--paper)]/80 px-4 py-1.5 font-medium transition hover:bg-[var(--paper)] disabled:opacity-50"
            >
              {history.loadingOlder ? "正在加载更早记录..." : "加载更早记录"}
            </button>
          )}
          {history.loading && <span role="status" aria-live="polite">正在加载会话...</span>}
        </div>
      )}
      {hideStream ? <div className="relative flex-1" /> : (
        <ChatStream {...stream} ref={scrollAreaRef} bottomInset={bottomInset} />
      )}
      {awayFromBottom && !hideStream && (
        <button
          type="button"
          aria-label="回到底部"
          title="回到底部"
          onClick={() => {
            const element = scrollAreaRef.current;
            if (element) element.scrollTo({ top: element.scrollHeight, behavior: "smooth" });
          }}
          className="absolute left-1/2 z-20 flex size-10 -translate-x-1/2 items-center justify-center rounded-full border border-[var(--line)] bg-[var(--paper)]/80 text-[var(--ink-soft)] shadow-[0_12px_28px_rgba(84,52,29,0.14)] backdrop-blur-xl transition hover:bg-[var(--paper)] hover:text-[var(--ink)]"
          style={{ bottom: bottomInset + 12 }}
        >
          <ArrowDown aria-hidden="true" className="size-4" />
        </button>
      )}
      <Composer
        {...composer}
        ref={textareaRef}
        shellRef={composerShellRef}
        onCompositionStart={() => { isComposingRef.current = true; }}
        onCompositionEnd={() => { isComposingRef.current = false; }}
        isComposing={() => isComposingRef.current}
      >
        {children}
      </Composer>
    </>
  );
}
