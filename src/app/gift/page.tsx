import { GiftUnwrapClient } from "@/components/envelope/GiftUnwrapClient";
import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";

export const dynamic = "force-dynamic";

interface GiftPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function GiftPage({ searchParams }: GiftPageProps) {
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
        <GiftUnwrapClient initialSearchParams={normalized} />
      </main>
      <Footer />
    </div>
  );
}
