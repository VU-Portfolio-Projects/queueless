import type { Metadata, Viewport } from "next";
import { Manrope, Noto_Sans_Telugu } from "next/font/google";
import "./globals.css";

const manrope = Manrope({
  variable: "--font-manrope",
  subsets: ["latin"],
  display: "swap",
});

const telugu = Noto_Sans_Telugu({
  variable: "--font-telugu",
  subsets: ["telugu"],
  weight: ["500", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "QueueLess: a live token queue for walk-in clinics",
    template: "%s | QueueLess",
  },
  description:
    "The desk issues a token in two taps, the waiting-room TV calls it out, and patients follow their place in line on their own phone. No app, no login.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#14161a" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${manrope.variable} ${telugu.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <a href="#main" className="sr-only-focusable btn btn-ink m-2 self-start">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
