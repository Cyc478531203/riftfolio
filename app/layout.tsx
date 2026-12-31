import type { Metadata } from "next";
import "./globals.css";
import "./analytics.css";
import "./identity.css";
import "./draft-stage.css";
import "./workspace.css";
import "./matches.css";

export const metadata: Metadata = {
  title: "折跃 Riftfolio · 个人峡谷研究室",
  description: "按分路研究个人战绩、英雄池和出装，推演每一次禁选的影响。",
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
