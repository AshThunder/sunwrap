import type { Metadata } from "next";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { BlinkPreviewClient } from "@/components/solana/BlinkPreviewClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sunwrap | Live Solana Blink & Actions Inspector",
  description:
    "Interactive Solana Actions v2.2.1 Blink card and live endpoint spec inspector for Sunwrap gifts, backed by real CoinGecko prices and Jupiter swap routing.",
};

interface BlinkPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function BlinkPage({ searchParams }: BlinkPageProps) {
  const resolved = await searchParams;
  const normalized: Record<string, string> = {};

  for (const [key, value] of Object.entries(resolved)) {
    if (Array.isArray(value)) {
      if (typeof value[0] === "string") normalized[key] = value[0];
    } else if (typeof value === "string") {
      normalized[key] = value;
    }
  }

  return (
    <div className="min-h-[100dvh] flex flex-col">
      <Navbar variant="gift" />
      <main className="flex-1 flex flex-col">
        <BlinkPreviewClient initialSearchParams={normalized} />
      </main>
      <Footer />
    </div>
  );
}
