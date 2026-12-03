import type { Metadata } from "next";
import "./globals.css";

import { PageTransition } from "@/components/layout/page-transition";
import { PetCompanion } from "@/components/pet/pet-companion";
import { themeInitScript } from "@/components/theme/theme";

export const metadata: Metadata = {
  title: "Narra Image",
  description: "AI 图像创作社区，支持文字生图、参考图编辑与多轮创作。",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme 由主题脚本在水合前写入，所以 html 上要允许属性不一致
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full bg-[var(--surface)] text-[var(--ink)]">
        <PageTransition>{children}</PageTransition>
        {/* 桌面宠物常驻：默认关闭，由 header 中的开关控制显隐 */}
        <PetCompanion />
      </body>
    </html>
  );
}
