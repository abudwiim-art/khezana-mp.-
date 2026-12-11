import type { Metadata, Viewport } from "next";
import { Almarai, Amiri_Quran } from "next/font/google";
import "./globals.css";

const almarai = Almarai({
  subsets: ["arabic"],
  weight: ["300", "400", "700", "800"],
  variable: "--font-almarai",
  display: "swap",
});

const amiriQuran = Amiri_Quran({
  subsets: ["arabic"],
  weight: "400",
  variable: "--font-amiri-quran",
  display: "swap",
});

export const metadata: Metadata = {
  title: "سكينة | استماع قرآني هادئ",
  description: "منصة استماع قرآني هادئة: قنوات تلاوة مختارة، مؤقت نوم، وآية للتدبر.",
  manifest: "/manifest.json",
  applicationName: "سكينة",
  appleWebApp: { capable: true, title: "سكينة", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
};

export const viewport: Viewport = {
  themeColor: "#0B1F3A",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={`${almarai.variable} ${amiriQuran.variable}`}>
      <body className="font-ui antialiased">{children}</body>
    </html>
  );
}
