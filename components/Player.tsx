"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CHANNELS, findChannel, type Channel } from "@/lib/channels";
import Visualizer from "./Visualizer";
import { MoonIcon, MuteIcon, NextIcon, PauseIcon, PlayIcon, PrevIcon, ShareIcon, VolumeIcon } from "./Icons";

const SLEEP_OPTIONS = [0, 15, 30, 60] as const;

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export default function Player() {
  const searchParams = useSearchParams();
  const audioRef = useRef<HTMLAudioElement>(null);
  const shouldPlayRef = useRef(false);

  const [channel, setChannel] = useState<Channel>(() => findChannel(searchParams.get("ch")));
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepLeft, setSleepLeft] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const index = CHANNELS.findIndex((c) => c.id === channel.id);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  }, []);

  // ---------- تبديل القنوات ----------
  const selectChannel = useCallback(
    (next: Channel, autoplay?: boolean) => {
      const audio = audioRef.current;
      shouldPlayRef.current = autoplay ?? (audio ? !audio.paused : false);
      setChannel(next);
    },
    []
  );

  const goNext = useCallback(() => {
    selectChannel(CHANNELS[(index + 1) % CHANNELS.length]);
  }, [index, selectChannel]);

  const goPrev = useCallback(() => {
    selectChannel(CHANNELS[(index - 1 + CHANNELS.length) % CHANNELS.length]);
  }, [index, selectChannel]);

  // تحميل المصدر عند تغيّر القناة وتحديث الرابط
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    setCurrent(0);
    setDuration(0);
    audio.src = channel.src;
    audio.load();
    if (shouldPlayRef.current) {
      setLoading(true);
      audio.play().catch(() => setLoading(false));
    }

    const url = new URL(window.location.href);
    url.searchParams.set("ch", channel.id);
    window.history.replaceState(null, "", url.toString());
  }, [channel]);

  // ---------- أحداث عنصر الصوت ----------
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onWaiting = () => setLoading(true);
    const onPlaying = () => {
      setLoading(false);
      setPlaying(true);
    };
    const onTime = () => setCurrent(audio.currentTime);
    const onMeta = () => setDuration(audio.duration || 0);
    const onEnded = () => {
      shouldPlayRef.current = true;
      setChannel((c) => {
        const i = CHANNELS.findIndex((x) => x.id === c.id);
        return CHANNELS[(i + 1) % CHANNELS.length];
      });
    };
    const onError = () => {
      setLoading(false);
      setPlaying(false);
      setError("تعذّر تحميل التلاوة. تحقّق من الاتصال وحاول مجددًا.");
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("loadedmetadata", onMeta);
    audio.addEventListener("durationchange", onMeta);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("loadedmetadata", onMeta);
      audio.removeEventListener("durationchange", onMeta);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      setLoading(true);
      setError(null);
      audio.play().catch(() => setLoading(false));
    } else {
      audio.pause();
    }
  }, []);

  const toggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setMuted(audio.muted);
  };

  const seek = (value: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    audio.currentTime = value;
    setCurrent(value);
  };

  // ---------- مؤقت النوم ----------
  const chooseSleep = (minutes: number) => {
    setSleepMinutes(minutes);
    setSleepEndsAt(minutes > 0 ? Date.now() + minutes * 60_000 : null);
    showToast(minutes > 0 ? `سيتوقف التشغيل بعد ${minutes} دقيقة` : "أُلغي مؤقت النوم");
  };

  useEffect(() => {
    if (!sleepEndsAt) {
      setSleepLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, sleepEndsAt - Date.now());
      setSleepLeft(left);
      if (left <= 0) {
        audioRef.current?.pause();
        setSleepEndsAt(null);
        setSleepMinutes(0);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [sleepEndsAt]);

  // ---------- المشاركة ----------
  const share = async () => {
    const url = `${window.location.origin}${window.location.pathname}?ch=${channel.id}`;
    const data = { title: `سكينة | ${channel.title}`, text: `${channel.title}: ${channel.reciter}، ${channel.surah}`, url };
    try {
      if (navigator.share) {
        await navigator.share(data);
        return;
      }
      await navigator.clipboard.writeText(url);
      showToast("نُسخ رابط القناة");
    } catch (e) {
      if ((e as DOMException)?.name !== "AbortError") showToast("تعذّرت المشاركة");
    }
  };

  // ---------- MediaSession (شاشة القفل) ----------
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: `${channel.surah}`,
      artist: channel.reciter,
      album: `سكينة · ${channel.title}`,
      artwork: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    });
  }, [channel]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const audio = audioRef.current;
    const handlers: [MediaSessionAction, MediaSessionActionHandler | null][] = [
      ["play", () => audio?.play()],
      ["pause", () => audio?.pause()],
      ["nexttrack", () => goNext()],
      ["previoustrack", () => goPrev()],
      [
        "seekto",
        (d) => {
          if (audio && d.seekTime != null) audio.currentTime = d.seekTime;
        },
      ],
      ["seekbackward", (d) => audio && (audio.currentTime = Math.max(0, audio.currentTime - (d.seekOffset ?? 10)))],
      ["seekforward", (d) => audio && (audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + (d.seekOffset ?? 10)))],
    ];
    for (const [action, handler] of handlers) {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        /* إجراء غير مدعوم في هذا المتصفح */
      }
    }
    return () => {
      for (const [action] of handlers) {
        try {
          ms.setActionHandler(action, null);
        } catch {
          /* تجاهل */
        }
      }
    };
  }, [goNext, goPrev]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = playing ? "playing" : "paused";
  }, [playing]);

  useEffect(() => {
    if (!("mediaSession" in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!duration || !Number.isFinite(duration)) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.min(current, duration),
      });
    } catch {
      /* تجاهل */
    }
  }, [current, duration]);

  // مفتاح المسافة للتشغيل والإيقاف
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === "Space" && (e.target as HTMLElement)?.tagName !== "INPUT") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay]);

  const pct = duration ? (current / duration) * 100 : 0;

  return (
    <section className="flex flex-col items-center">
      <audio ref={audioRef} preload="metadata" />

      {/* القنوات */}
      <nav aria-label="القنوات" className="grid w-full grid-cols-2 gap-2 sm:grid-cols-3 [&>*:last-child:nth-child(odd)]:col-span-2 sm:[&>*:last-child:nth-child(odd)]:col-span-1">
        {CHANNELS.map((c) => {
          const active = c.id === channel.id;
          return (
            <button
              key={c.id}
              onClick={() => selectChannel(c, true)}
              aria-pressed={active}
              className={`rounded-2xl border px-3 py-2.5 text-sm transition-all duration-300 ${
                active
                  ? "border-gold bg-gold/15 font-bold text-gold shadow-[0_0_20px_rgba(201,162,75,0.15)]"
                  : "border-white/10 bg-white/[0.03] text-white/75 hover:border-gold/40 hover:text-white"
              }`}
            >
              {c.title}
            </button>
          );
        })}
      </nav>

      {/* زر التشغيل مع الموجات */}
      <div className="relative mt-10 flex h-[260px] w-[260px] items-center justify-center">
        <div className="absolute inset-[22%] rounded-full bg-gold/10 blur-2xl animate-breathe" />
        <Visualizer active={playing} />
        <button
          onClick={togglePlay}
          aria-label={playing ? "إيقاف مؤقت" : "تشغيل"}
          className="relative z-10 flex h-24 w-24 items-center justify-center rounded-full bg-gold text-navy-deep shadow-[0_8px_40px_rgba(201,162,75,0.35)] transition-transform duration-200 hover:scale-105 active:scale-95"
        >
          {loading ? (
            <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-navy-deep/30 border-t-navy-deep" />
          ) : playing ? (
            <PauseIcon className="h-9 w-9" />
          ) : (
            <PlayIcon className="h-9 w-9 translate-x-[2px]" />
          )}
        </button>
      </div>

      {/* معلومات القناة */}
      <div key={channel.id} className="mt-4 text-center animate-fadeIn">
        <p className="text-lg font-bold text-white">{channel.surah}</p>
        <p className="mt-1 text-sm text-gold">{channel.reciter}</p>
      </div>

      {/* شريط التقدم */}
      <div className="mt-6 w-full">
        <input
          type="range"
          className="progress w-full"
          min={0}
          max={duration || 0}
          step={0.1}
          value={current}
          disabled={!duration}
          onChange={(e) => seek(Number(e.target.value))}
          aria-label="موضع التلاوة"
          style={{
            background: `linear-gradient(to left, #C9A24B ${pct}%, rgba(255,255,255,0.15) ${pct}%)`,
          }}
        />
        <div className="mt-2 flex justify-between text-xs tabular-nums text-white/50">
          <span dir="ltr">{formatTime(current)}</span>
          <span dir="ltr">{formatTime(duration)}</span>
        </div>
      </div>

      {/* أدوات التحكم */}
      <div className="mt-4 flex w-full items-center justify-between">
        <button onClick={toggleMute} aria-label={muted ? "إلغاء الكتم" : "كتم الصوت"} className="rounded-full p-3 text-white/70 hover:text-gold">
          {muted ? <MuteIcon className="h-6 w-6" /> : <VolumeIcon className="h-6 w-6" />}
        </button>
        <div className="flex items-center gap-4">
          <button onClick={goPrev} aria-label="القناة السابقة" className="rounded-full p-3 text-white/80 hover:text-gold">
            <PrevIcon className="h-6 w-6 -scale-x-100" />
          </button>
          <button onClick={goNext} aria-label="القناة التالية" className="rounded-full p-3 text-white/80 hover:text-gold">
            <NextIcon className="h-6 w-6 -scale-x-100" />
          </button>
        </div>
        <button onClick={share} aria-label="مشاركة رابط القناة" className="rounded-full p-3 text-white/70 hover:text-gold">
          <ShareIcon className="h-6 w-6" />
        </button>
      </div>

      {/* مؤقت النوم */}
      <div className="mt-4 flex w-full items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2">
        <MoonIcon className="mx-1 h-5 w-5 shrink-0 text-gold" />
        <span className="text-xs text-white/60">مؤقت النوم</span>
        <div className="ms-auto flex gap-1">
          {SLEEP_OPTIONS.map((m) => (
            <button
              key={m}
              onClick={() => chooseSleep(m)}
              aria-pressed={sleepMinutes === m}
              className={`rounded-xl px-2.5 py-1.5 text-xs transition-colors ${
                sleepMinutes === m ? "bg-gold font-bold text-navy-deep" : "text-white/70 hover:bg-white/10"
              }`}
            >
              {m === 0 ? "إيقاف" : `${m} د`}
            </button>
          ))}
        </div>
      </div>
      {sleepLeft > 0 && (
        <p className="mt-2 text-xs text-gold/80">
          يتوقف بعد <span dir="ltr">{formatTime(sleepLeft / 1000)}</span>
        </p>
      )}

      {error && <p className="mt-4 text-center text-sm text-red-300">{error}</p>}

      {/* آية التدبر */}
      <figure key={`ayah-${channel.id}`} className="mt-8 w-full rounded-3xl border border-gold/20 bg-white/[0.03] px-5 py-6 text-center animate-fadeIn">
        <figcaption className="mb-3 text-xs tracking-wide text-gold/80">آية للتدبّر</figcaption>
        <blockquote
          className={`font-quran leading-[2.4] text-white ${
            channel.ayah.length > 140 ? "text-xl sm:text-2xl" : "text-2xl sm:text-[1.7rem]"
          }`}
        >
          ﴿{channel.ayah}﴾
        </blockquote>
        <p className="mt-2 text-xs text-white/50">[{channel.ayahRef}]</p>
      </figure>

      {toast && (
        <div role="status" className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 whitespace-nowrap rounded-full bg-gold px-5 py-2 text-sm font-bold text-navy-deep shadow-lg">
          {toast}
        </div>
      )}
    </section>
  );
}
