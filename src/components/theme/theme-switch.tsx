"use client";

import { useSyncExternalStore } from "react";
import { Monitor, Moon, Sun, type LucideIcon } from "lucide-react";

import { THEME_CHANGE_EVENT, THEME_STORAGE_KEY, type ThemeChoice } from "@/components/theme/theme";
import { cn } from "@/lib/utils";

const OPTIONS: { value: ThemeChoice; label: string; Icon: LucideIcon }[] = [
  { value: "light", label: "浅色", Icon: Sun },
  { value: "dark", label: "深色", Icon: Moon },
  { value: "system", label: "跟随系统", Icon: Monitor },
];

function readChoice(): ThemeChoice {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

function subscribe(onChange: () => void) {
  window.addEventListener(THEME_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(THEME_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function saveChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, choice);
  } catch {
    // 浏览器不让存时选择不会生效，页面其他功能不受影响
  }
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

// 深浅色开关：浅色 / 深色 / 跟随系统。顶栏只放图标，手机菜单里用 showLabels 带上字。
export function ThemeSwitch({ showLabels = false }: { showLabels?: boolean }) {
  const current = useSyncExternalStore(subscribe, readChoice, () => "system");

  return (
    <div
      role="group"
      aria-label="深浅色"
      className="inline-flex shrink-0 items-center gap-0.5 rounded-full border border-[var(--line)] bg-[var(--surface-strong)]/60 p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => (
        <button
          key={value}
          type="button"
          title={label}
          aria-label={showLabels ? undefined : label}
          aria-pressed={current === value}
          onClick={() => saveChoice(value)}
          className={cn(
            "inline-flex items-center gap-1 rounded-full p-1.5 text-xs transition",
            showLabels && "px-2.5",
            current === value
              ? "bg-[var(--paper)] text-[var(--ink)] shadow-sm"
              : "text-[var(--ink-soft)] hover:text-[var(--ink)]",
          )}
        >
          <Icon aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
          {showLabels ? label : null}
        </button>
      ))}
    </div>
  );
}
