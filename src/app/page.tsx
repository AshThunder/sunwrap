import { Footer } from "@/components/layout/Footer";
import { Navbar } from "@/components/layout/Navbar";
import { SunwrapHomeClient } from "@/components/studio/SunwrapHomeClient";

export default function HomePage() {
  return (
    <div className="min-h-[100dvh] flex flex-col">
      <Navbar variant="home" />
      <main className="flex-1">
        <SunwrapHomeClient />
      </main>
      <Footer />
    </div>
  );
}
