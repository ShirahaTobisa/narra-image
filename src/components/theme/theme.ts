// 深浅色：用户的选择存在这台浏览器的 localStorage 里（没存 = 跟随系统），
// <html data-theme> 只由下面这段脚本写入，开关组件只负责存选择、发通知。
export type ThemeChoice = "light" | "dark" | "system";

export const THEME_STORAGE_KEY = "narra:theme";
export const THEME_CHANGE_EVENT = "narra:theme:change";

// 放在 <head> 里：页面画出来之前就定好深浅色，避免先闪一下白；之后跟着系统设置、本页和其他标签页的切换更新。
export const themeInitScript = `(() => {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    let choice = null;
    try { choice = localStorage.getItem("${THEME_STORAGE_KEY}"); } catch {}
    root.dataset.theme = choice === "dark" || (choice !== "light" && media.matches) ? "dark" : "light";
  };
  apply();
  media.addEventListener("change", apply);
  addEventListener("${THEME_CHANGE_EVENT}", apply);
  addEventListener("storage", (event) => { if (event.key === "${THEME_STORAGE_KEY}") apply(); });
})();`;
