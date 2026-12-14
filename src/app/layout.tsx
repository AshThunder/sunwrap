import type { Metadata } from "next";
import {
  EB_Garamond,
  IBM_Plex_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import { FiatCurrencyProvider } from "@/components/layout/FiatCurrencyContext";
import { SolanaProvider } from "@/components/solana/SolanaProvider";
import "./globals.css";

const ebGaramond = EB_Garamond({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_APP_URL || "https://sunwrap.vercel.app"
  ),
  title: "Sunwrap | Wrap & gift Solana's long tail, safely",
  description:
    "Wrap tokenized gold, stocks, or Solana favorites inside a tactile wax-sealed gift envelope with live CoinGecko safety checks and one-tap Jupiter cash-out.",
  openGraph: {
    title: "Sunwrap | Wrap & gift Solana's long tail, safely",
    description:
      "Gift tokenized gold, stocks, or Solana favorites in a wax-sealed envelope with live CoinGecko safety checks and one-tap Jupiter cash-out.",
    url: "/",
    siteName: "Sunwrap",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Sunwrap | Wrap & gift Solana's long tail, safely",
    description:
      "Gift tokenized gold, stocks, or Solana favorites in a wax-sealed envelope with live CoinGecko safety checks and one-tap Jupiter cash-out.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      style={{ colorScheme: "light" }}
      className={`${ebGaramond.variable} ${plusJakarta.variable} ${ibmPlexMono.variable}`}
    >
      <body className="min-h-[100dvh] flex flex-col bg-[var(--bg-linen)] text-[var(--ink-primary)] font-sans antialiased">
        <SolanaProvider>
          <FiatCurrencyProvider>{children}</FiatCurrencyProvider>
        </SolanaProvider>
        {/* Fixed cotton-rag paper grain overlay rendered once at root */}
        <div className="sunwrap-paper-grain" aria-hidden="true" />
      </body>
    </html>
  );
}
