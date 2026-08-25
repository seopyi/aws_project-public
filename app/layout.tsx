import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./eatsafe-theme.css";
import "./eatsafe-components.css";
import "./customer-theme.css";

export const metadata: Metadata = {
  title: "먹어도돼 · EatSafe Korea",
  description: "알레르기와 식이 조건에 맞춰 다시 조립되는 검증형 한식 메뉴",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f5ecda",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
