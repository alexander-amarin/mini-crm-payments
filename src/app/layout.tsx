import type { Metadata, Viewport } from "next";
import { Onest } from "next/font/google";
import "./globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin", "cyrillic", "cyrillic-ext"] });

export const metadata: Metadata = { title: "Облік оплат", description: "Клієнти, рахунки та борги", robots: { index: false } };
export const viewport: Viewport = { themeColor: "#17332d" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="uk" className={onest.variable}>
      <body className="min-h-dvh bg-paper font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
