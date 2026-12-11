import { Suspense } from "react";
import Player from "@/components/Player";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]">
      <header className="mb-6 text-center">
        <h1 className="text-3xl font-extrabold tracking-wide text-white">
          سكينة<span className="text-gold">.</span>
        </h1>
        <p className="mt-1 text-sm font-light text-white/60">استمع بقلبك، وتدبّر بهدوء</p>
      </header>
      <Suspense fallback={<div className="mt-20 text-center text-white/50">جارٍ التحميل…</div>}>
        <Player />
      </Suspense>
      <footer className="mt-auto pt-10 text-center text-xs text-white/35">
        تلاوات القرّاء من خوادم MP3Quran
      </footer>
    </main>
  );
}
