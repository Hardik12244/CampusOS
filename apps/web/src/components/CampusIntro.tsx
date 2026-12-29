"use client";

import gsap from "gsap";
import { Volume2, VolumeX } from "lucide-react";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_VOLUME = 0.55;
const AUDIO_PREF_STORAGE_KEY = "campusos_intro_muted_v1";
const REVEAL_CLEANUP_MS = 1100;
const FAILSAFE_TIMEOUT_MS = 9500;
const AUDIO_FADE_OUT_START_SEC = 5.15;

function readSavedMutePreference(): boolean {
  try {
    return window.localStorage.getItem(AUDIO_PREF_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSavedMutePreference(muted: boolean): void {
  try {
    window.localStorage.setItem(AUDIO_PREF_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // Ignore storage errors (private browsing / restricted iframes)
  }
}

/* Document-level lifecycle tracking: resets on every full load/reload/new tab,
   persists across client-side Next.js route changes so internal nav never replays. */
let documentIntroCompleted = false;
let activeAudioCleanup: (() => void) | null = null;
const INITIAL_DOCUMENT_PATH = typeof window !== "undefined" ? window.location.pathname : null;

const AUDIO_SOURCES = ["/campus-intro/audio/campus-ambience.mp3"] as const;

const LAYER_ASSETS = {
  sky: "/campus-intro/layers/sky-campus.jpg",
  students: "/campus-intro/layers/students-main.png",
  desk: "/campus-intro/layers/foreground-desk.png",
  foliageLeft: "/campus-intro/layers/foliage-left.png",
  foliageRight: "/campus-intro/layers/foliage-right.png",
  fallback: "/campus-intro/fallback.jpg",
} as const;

type IntroMode = "full" | "lightweight" | "reduced";
type AudioStatus = "idle" | "playing" | "blocked" | "muted";

const IS_DEV = process.env.NODE_ENV === "development";

function logAudioDebug(event: string, details?: Record<string, unknown>): void {
  if (!IS_DEV) return;
  if (details) {
    console.info(`[CampusIntro Audio] ${event}`, details);
  } else {
    console.info(`[CampusIntro Audio] ${event}`);
  }
}

interface CampusIntroProps {
  /** Force play immediately regardless of document lifecycle state (useful in isolated previews/tests). */
  forcePlay?: boolean;
  /** Optional callback fired when the intro finishes or is skipped. */
  onComplete?: () => void;
}

function detectIntroMode(): IntroMode {
  if (typeof window === "undefined") return "reduced";
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    return "reduced";
  }
  const nav = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
    deviceMemory?: number;
  };
  const lowCores = typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2;
  const lowMemory = typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2;
  const saveData = Boolean(nav.connection?.saveData);
  const slowNet =
    nav.connection?.effectiveType === "slow-2g" || nav.connection?.effectiveType === "2g";
  if (lowCores || lowMemory || saveData || slowNet) {
    return "lightweight";
  }
  return "full";
}

function setRootIntroState(state: "pending" | "revealing" | null): void {
  if (typeof document === "undefined") return;
  if (state) {
    document.documentElement.dataset.campusIntro = state;
  } else {
    delete document.documentElement.dataset.campusIntro;
  }
}

/* Crisp hand-drawn cartoon ecosystem icon badges matching the reference palette */
function CalendarStickerIcon() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="68"
        height="68"
        rx="18"
        fill="#C8F36A"
        stroke="#171717"
        strokeWidth="4.2"
      />
      <rect
        x="20"
        y="24"
        width="40"
        height="34"
        rx="7"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.6"
      />
      <path d="M20 34H60" stroke="#171717" strokeWidth="3.6" />
      <path
        d="M30 18V27M50 18V27"
        stroke="#171717"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <rect x="28" y="40" width="6" height="5" rx="1.5" fill="#171717" />
      <rect x="37" y="40" width="6" height="5" rx="1.5" fill="#171717" />
      <rect x="46" y="40" width="6" height="5" rx="1.5" fill="#C8F36A" stroke="#171717" strokeWidth="1.5" />
      <rect x="28" y="48" width="6" height="5" rx="1.5" fill="#171717" />
      <rect x="37" y="48" width="6" height="5" rx="1.5" fill="#171717" />
    </svg>
  );
}

function CodeLaptopStickerIcon() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="68"
        height="68"
        rx="18"
        fill="#C8F36A"
        stroke="#171717"
        strokeWidth="4.2"
      />
      <rect
        x="19"
        y="22"
        width="42"
        height="27"
        rx="5"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.6"
      />
      <path
        d="M14 55H66L61 49H19L14 55Z"
        fill="#171717"
        stroke="#171717"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M32 30L26 35.5L32 41M48 30L54 35.5L48 41M42 29L38 42"
        stroke="#171717"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </svg>
  );
}

function ChatStickerIcon() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="68"
        height="68"
        rx="18"
        fill="#FFB066"
        stroke="#171717"
        strokeWidth="4.2"
      />
      <path
        d="M20 38C20 27.5 28.9 20 40 20C51.1 20 60 27.5 60 38C60 48.5 51.1 56 40 56C36.6 56 33.4 55.3 30.6 54L21 58L24.2 48.8C21.5 45.8 20 42.1 20 38Z"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.6"
        strokeLinejoin="round"
      />
      <circle cx="31" cy="38" r="3" fill="#171717" />
      <circle cx="40" cy="38" r="3" fill="#171717" />
      <circle cx="49" cy="38" r="3" fill="#171717" />
    </svg>
  );
}

function BriefcaseStickerIcon() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="68"
        height="68"
        rx="18"
        fill="#C8F36A"
        stroke="#171717"
        strokeWidth="4.2"
      />
      <path
        d="M32 27V23C32 20.8 33.8 19 36 19H44C46.2 19 48 20.8 48 23V27"
        fill="none"
        stroke="#171717"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <rect
        x="18"
        y="27"
        width="44"
        height="31"
        rx="6"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.6"
      />
      <path d="M18 40C28 45 52 45 62 40" stroke="#171717" strokeWidth="3.2" fill="none" />
      <rect x="35" y="38" width="10" height="7" rx="2" fill="#C8F36A" stroke="#171717" strokeWidth="2.4" />
    </svg>
  );
}

function CommunityStickerIcon() {
  return (
    <svg viewBox="0 0 80 80" className="h-full w-full" aria-hidden="true">
      <rect
        x="6"
        y="6"
        width="68"
        height="68"
        rx="18"
        fill="#FFB066"
        stroke="#171717"
        strokeWidth="4.2"
      />
      <circle cx="27" cy="34" r="6" fill="#FFFDF6" stroke="#171717" strokeWidth="3.2" />
      <circle cx="53" cy="34" r="6" fill="#FFFDF6" stroke="#171717" strokeWidth="3.2" />
      <path
        d="M17 53C17 47 21.5 43 27 43C30 43 32.5 44 34.3 45.8"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M63 53C63 47 58.5 43 53 43C50 43 47.5 44 45.7 45.8"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <circle cx="40" cy="31" r="7.5" fill="#FFFDF6" stroke="#171717" strokeWidth="3.4" />
      <path
        d="M27 56C27 48.2 32.8 43 40 43C47.2 43 53 48.2 53 56Z"
        fill="#FFFDF6"
        stroke="#171717"
        strokeWidth="3.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const FLOATING_ICONS = [
  { id: "calendar", x: 215, y: 120, rotate: -10, Component: CalendarStickerIcon },
  { id: "code", x: 398, y: 80, rotate: -5, Component: CodeLaptopStickerIcon },
  { id: "chat", x: 632, y: 66, rotate: 2, Component: ChatStickerIcon },
  { id: "briefcase", x: 860, y: 84, rotate: 7, Component: BriefcaseStickerIcon },
  { id: "community", x: 1052, y: 128, rotate: 11, Component: CommunityStickerIcon },
] as const;

function setElementVolume(el: HTMLAudioElement, value: number): void {
  el.volume = Math.max(0, Math.min(1, value));
}

function createConfiguredAudio(): HTMLAudioElement {
  const el = document.createElement("audio");
  el.preload = "auto";
  el.loop = false;
  el.muted = false;
  el.src = AUDIO_SOURCES[0];
  setElementVolume(el, 0);
  el.load();
  return el;
}

/* Exact focal coordinates on the 1344×756 artboard (aligned with scaled students layer) */
const WORDMARK_STAGE = { x: 755, y: 487 };
const CHECKMARK_NATIVE = { x: 795, y: 586 };

export function CampusIntro({ forcePlay = false, onComplete }: CampusIntroProps) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  const [visible, setVisible] = useState(false);
  const [introMode, setIntroMode] = useState<IntroMode>("full");
  const [useFallbackImage, setUseFallbackImage] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [audioStatus, setAudioStatus] = useState<AudioStatus>("idle");

  const rootRef = useRef<HTMLDivElement>(null);
  const portalZoomRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const skyRef = useRef<HTMLDivElement>(null);
  const sunRef = useRef<HTMLDivElement>(null);
  const birdsRef = useRef<SVGSVGElement>(null);
  const studentsRef = useRef<HTMLDivElement>(null);
  const deskRef = useRef<HTMLDivElement>(null);
  const foliageLeftRef = useRef<HTMLDivElement>(null);
  const foliageRightRef = useRef<HTMLDivElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);
  const focusVignetteRef = useRef<HTMLDivElement>(null);
  const wordmarkGlowRef = useRef<SVGRectElement>(null);
  const wordmarkGroupRef = useRef<SVGGElement>(null);
  const portalOverlayRef = useRef<HTMLDivElement>(null);
  const portalBrandRef = useRef<HTMLDivElement>(null);
  const iconsLayerRef = useRef<HTMLDivElement>(null);
  const connectSvgRef = useRef<SVGSVGElement>(null);
  const pulseRingRef = useRef<SVGCircleElement>(null);
  const sparklesRef = useRef<SVGGElement>(null);
  const cardFlyingLeftRef = useRef<HTMLDivElement>(null);
  const cardFlyingRightRef = useRef<HTMLDivElement>(null);
  const steamRef = useRef<SVGGElement>(null);
  const fallbackWrapRef = useRef<HTMLDivElement>(null);
  const blinkCenterRef = useRef<SVGGElement>(null);
  const blinkLeftGirlRef = useRef<SVGGElement>(null);
  const blinkRightBoyRef = useRef<SVGGElement>(null);
  const fallingLeavesRef = useRef<HTMLDivElement>(null);
  const badgeBrandRef = useRef<HTMLDivElement>(null);

  const timelineRef = useRef<gsap.core.Timeline | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioListenersCleanupRef = useRef<(() => void) | null>(null);
  const audioFadeRafRef = useRef<number | null>(null);
  const introStartPerfRef = useRef<number | null>(null);
  const isFinishedRef = useRef(false);
  const mutedRef = useRef(false);
  const revealTimerRef = useRef<number | null>(null);
  const failsafeTimerRef = useRef<number | null>(null);
  const failedLayersRef = useRef(0);
  const assetFailTriggeredRef = useRef(false);

  const stopAndDisposeAudio = useCallback((immediate = false) => {
    if (audioFadeRafRef.current !== null) {
      window.cancelAnimationFrame(audioFadeRafRef.current);
      audioFadeRafRef.current = null;
    }

    const audioEl = audioRef.current;

    const finalize = () => {
      if (audioListenersCleanupRef.current) {
        audioListenersCleanupRef.current();
        audioListenersCleanupRef.current = null;
      }
      try {
        if (audioEl) {
          audioEl.pause();
          audioEl.currentTime = 0;
          audioEl.muted = false;
          audioEl.removeAttribute("src");
          audioEl.load();
        }
      } catch {
        // Ignore teardown errors
      }
      if (audioRef.current === audioEl) {
        audioRef.current = null;
      }
      activeAudioCleanup = null;
    };

    if (immediate || !audioEl) {
      finalize();
      return;
    }

    const startVol = audioEl.volume;
    const startTs = performance.now();
    const fadeMs = 650;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTs) / fadeMs);
      setElementVolume(audioEl, startVol * (1 - progress));
      if (progress < 1) {
        audioFadeRafRef.current = window.requestAnimationFrame(step);
      } else {
        audioFadeRafRef.current = null;
        finalize();
      }
    };

    audioFadeRafRef.current = window.requestAnimationFrame(step);
  }, []);

  const fadeAudioTo = useCallback((target: number, durationMs: number) => {
    if (audioFadeRafRef.current !== null) {
      window.cancelAnimationFrame(audioFadeRafRef.current);
      audioFadeRafRef.current = null;
    }
    const audioEl = audioRef.current;
    if (!audioEl) return;

    const startVol = audioEl.volume;
    const startTs = performance.now();

    const step = (now: number) => {
      const progress = Math.min(1, (now - startTs) / durationMs);
      const eased = 1 - (1 - progress) * (1 - progress);
      const next = startVol + (target - startVol) * eased;
      setElementVolume(audioEl, next);
      if (progress < 1) {
        audioFadeRafRef.current = window.requestAnimationFrame(step);
      } else {
        audioFadeRafRef.current = null;
        logAudioDebug("Fade completed", {
          targetVolume: target,
          currentVolume: Number(audioEl.volume.toFixed(3)),
          muted: audioEl.muted,
          paused: audioEl.paused,
        });
      }
    };

    audioFadeRafRef.current = window.requestAnimationFrame(step);
  }, []);

  const finishIntro = useCallback(
    (reason: "complete" | "skip" | "error" | "reduced") => {
      if (isFinishedRef.current) return;
      isFinishedRef.current = true;

      if (failsafeTimerRef.current !== null) {
        window.clearTimeout(failsafeTimerRef.current);
        failsafeTimerRef.current = null;
      }

      documentIntroCompleted = true;

      if (timelineRef.current) {
        timelineRef.current.kill();
        timelineRef.current = null;
      }
      if (portalZoomRef.current) {
        gsap.killTweensOf(portalZoomRef.current);
      }

      const overlay = rootRef.current;

      const teardown = () => {
        stopAndDisposeAudio(reason === "error" || reason === "reduced");
        setVisible(false);
        setAudioStatus("idle");
        onComplete?.();
      };

      if (reason === "error") {
        setRootIntroState(null);
        teardown();
        return;
      }

      setRootIntroState("revealing");
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
      revealTimerRef.current = window.setTimeout(() => {
        setRootIntroState(null);
        revealTimerRef.current = null;
      }, REVEAL_CLEANUP_MS);

      if (reason === "complete" || reason === "reduced" || !overlay) {
        teardown();
        return;
      }

      // Smooth fade-out on Skip / Escape
      stopAndDisposeAudio(false);
      gsap.to(overlay, {
        opacity: 0,
        scale: 1.03,
        duration: 0.42,
        ease: "power2.inOut",
        onComplete: teardown,
      });
    },
    [onComplete, stopAndDisposeAudio],
  );

  // Single unified audio startup function used by initial load, unmute, first user gesture, and recovery.
  // Uses HTMLAudioElement directly (no suspended AudioContext deadlock!).
  const startAudio = useCallback(
    async ({
      userInitiated = false,
      reason = "initial",
    }: {
      userInitiated?: boolean;
      reason?: "initial" | "unmute" | "gesture";
    } = {}) => {
      if (isFinishedRef.current || mutedRef.current) {
        logAudioDebug("Skipped startAudio", {
          reason,
          finished: isFinishedRef.current,
          muted: mutedRef.current,
        });
        return;
      }

      const timelineElapsedSec =
        timelineRef.current?.time() ??
        (introStartPerfRef.current !== null
          ? Math.max(0, (performance.now() - introStartPerfRef.current) / 1000)
          : 0);

      // Do not start audio if intro has already reached its final fade-out window
      if (userInitiated && timelineElapsedSec >= AUDIO_FADE_OUT_START_SEC) {
        setAudioStatus("idle");
        return;
      }

      let audioEl = audioRef.current;
      if (!audioEl) {
        if (activeAudioCleanup) {
          activeAudioCleanup();
          activeAudioCleanup = null;
        }
        audioEl = createConfiguredAudio();

        const onPlaying = () => {
          if (isFinishedRef.current || mutedRef.current) return;
          setAudioStatus("playing");
          logAudioDebug("Actual playback started", {
            currentTime: Number(audioEl!.currentTime.toFixed(2)),
            volume: Number(audioEl!.volume.toFixed(3)),
            muted: audioEl!.muted,
            paused: audioEl!.paused,
          });
        };
        const onPause = () => {
          if (isFinishedRef.current) return;
          if (mutedRef.current) {
            setAudioStatus("muted");
          } else {
            setAudioStatus("blocked");
          }
        };
        const onEnded = () => {
          if (isFinishedRef.current) return;
          setAudioStatus("idle");
        };
        const onError = () => {
          logAudioDebug("Audio element error", {
            errorCode: audioEl!.error?.code ?? null,
            errorMessage: audioEl!.error?.message ?? "unknown",
          });
          if (!isFinishedRef.current) {
            setAudioStatus("blocked");
          }
        };

        audioEl.addEventListener("playing", onPlaying);
        audioEl.addEventListener("pause", onPause);
        audioEl.addEventListener("ended", onEnded);
        audioEl.addEventListener("error", onError);
        audioListenersCleanupRef.current = () => {
          audioEl!.removeEventListener("playing", onPlaying);
          audioEl!.removeEventListener("pause", onPause);
          audioEl!.removeEventListener("ended", onEnded);
          audioEl!.removeEventListener("error", onError);
        };

        audioRef.current = audioEl;
        activeAudioCleanup = () => stopAndDisposeAudio(true);

        logAudioDebug("Audio initialized", {
          reason,
          src: audioEl.src,
          muted: audioEl.muted,
          volume: audioEl.volume,
          targetVolume: DEFAULT_VOLUME,
          readyState: audioEl.readyState,
          audioContextState: "not-used (direct HTMLAudioElement)",
        });
      }

      // Ensure element is explicitly unmuted before attempting playback
      audioEl.muted = false;

      // Synchronize audio timestamp with the current animation position without restarting animation
      const syncOffset = () => {
        if (!audioEl || !Number.isFinite(audioEl.duration) || audioEl.duration <= 0) return;
        const latestElapsed =
          timelineRef.current?.time() ??
          (introStartPerfRef.current !== null
            ? Math.max(0, (performance.now() - introStartPerfRef.current) / 1000)
            : 0);
        const clamped = Math.max(0, Math.min(latestElapsed, Math.max(0, audioEl.duration - 0.15)));
        try {
          if (Math.abs(audioEl.currentTime - clamped) > 0.25) {
            audioEl.currentTime = clamped;
          }
        } catch {
          // Ignore seek errors before audio buffer is seekable
        }
      };

      if (userInitiated && audioEl.readyState >= 1) {
        syncOffset();
      } else if (userInitiated) {
        audioEl.addEventListener("loadedmetadata", syncOffset, { once: true });
      }

      // Start smoothly from low volume only if paused; otherwise just ramp to target volume
      if (audioEl.paused && audioEl.volume === 0) {
        setElementVolume(audioEl, 0.01);
      }

      logAudioDebug("Attempting audio.play()", {
        reason,
        muted: audioEl.muted,
        volume: Number(audioEl.volume.toFixed(3)),
        currentTime: Number(audioEl.currentTime.toFixed(2)),
        audioContextState: "not-used (direct HTMLAudioElement)",
      });

      try {
        await audioEl.play();
        if (isFinishedRef.current || mutedRef.current) {
          audioEl.pause();
          return;
        }
        if (userInitiated) {
          syncOffset();
        }
        setAudioStatus("playing");
        logAudioDebug("Playback promise resolved", {
          reason,
          muted: audioEl.muted,
          volume: Number(audioEl.volume.toFixed(3)),
          paused: audioEl.paused,
          currentTime: Number(audioEl.currentTime.toFixed(2)),
        });
        fadeAudioTo(DEFAULT_VOLUME, userInitiated ? 350 : 1000);
      } catch (err: unknown) {
        const errorName = err instanceof Error ? err.name : "UnknownError";
        const errorMessage = err instanceof Error ? err.message : String(err);
        setAudioStatus("blocked");
        logAudioDebug("Playback promise rejected", {
          reason,
          errorName,
          errorMessage,
          muted: audioEl.muted,
          volume: Number(audioEl.volume.toFixed(3)),
        });
      }
    },
    [fadeAudioTo, stopAndDisposeAudio],
  );

  const toggleMute = useCallback(() => {
    // If autoplay was blocked and the user taps the speaker icon while not manually muted, start audio
    if (audioStatus === "blocked" && !isMuted) {
      mutedRef.current = false;
      setIsMuted(false);
      writeSavedMutePreference(false);
      void startAudio({ userInitiated: true, reason: "unmute" });
      return;
    }

    const nextMuted = !isMuted;
    mutedRef.current = nextMuted;
    setIsMuted(nextMuted);
    writeSavedMutePreference(nextMuted);

    const audioEl = audioRef.current;
    if (nextMuted) {
      if (audioEl) {
        audioEl.muted = true;
      }
      setAudioStatus("muted");
      fadeAudioTo(0, 180);
      logAudioDebug("User muted audio", {
        muted: true,
        currentVolume: audioEl ? Number(audioEl.volume.toFixed(3)) : 0,
      });
    } else {
      if (audioEl) {
        audioEl.muted = false;
      }
      void startAudio({ userInitiated: true, reason: "unmute" });
    }
  }, [audioStatus, fadeAudioTo, isMuted, startAudio]);

  // Play automatically on every fresh homepage document load / reload / new tab.
  // Never replay on client-side internal Next.js navigation or re-renders.
  useEffect(() => {
    let cancelled = false;

    if (!isHome) {
      documentIntroCompleted = true;
      setRootIntroState(null);
      stopAndDisposeAudio(true);
      if (timelineRef.current) {
        timelineRef.current.kill();
        timelineRef.current = null;
      }
      if (portalZoomRef.current) {
        gsap.killTweensOf(portalZoomRef.current);
      }
      queueMicrotask(() => {
        if (cancelled) return;
        setVisible(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const landedOnHome = INITIAL_DOCUMENT_PATH === "/";
    if (!forcePlay && (documentIntroCompleted || !landedOnHome)) {
      documentIntroCompleted = true;
      setRootIntroState(null);
      queueMicrotask(() => {
        if (cancelled) return;
        setVisible(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const mode = detectIntroMode();
    const savedMuted = readSavedMutePreference();
    isFinishedRef.current = false;
    failedLayersRef.current = 0;
    assetFailTriggeredRef.current = false;
    mutedRef.current = savedMuted;
    setRootIntroState("pending");

    queueMicrotask(() => {
      if (cancelled) return;
      setIsMuted(savedMuted);
      setAudioStatus(savedMuted ? "muted" : "idle");
      setUseFallbackImage(mode !== "full");
      setIntroMode(mode);
      setVisible(true);
    });

    return () => {
      cancelled = true;
    };
  }, [forcePlay, isHome, stopAndDisposeAudio]);

  // If browser blocks audible autoplay, silently listen once for the first permitted click, tap,
  // or key press during the intro and start synced audio automatically without showing any prompt.
  useEffect(() => {
    if (!visible || audioStatus !== "blocked" || isMuted || introMode === "reduced") return;

    let handled = false;

    const cleanup = () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
      window.removeEventListener("click", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };

    const unlockAudio = (event: Event) => {
      if (handled) return;
      if (event instanceof KeyboardEvent && event.key === "Escape") return;
      const target = event.target as HTMLElement | null;
      // Dedicated control buttons already call toggleMute / finishIntro directly
      if (target?.closest("button")) return;
      if (mutedRef.current || isFinishedRef.current) {
        cleanup();
        return;
      }
      handled = true;
      cleanup();
      void startAudio({ userInitiated: true, reason: "gesture" });
    };

    window.addEventListener("pointerdown", unlockAudio, { passive: true });
    window.addEventListener("touchstart", unlockAudio, { passive: true });
    window.addEventListener("click", unlockAudio, { passive: true });
    window.addEventListener("keydown", unlockAudio);
    return cleanup;
  }, [audioStatus, introMode, isMuted, startAudio, visible]);

  // Escape key skips immediately
  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        finishIntro("skip");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finishIntro, visible]);

  // Lock page scrolling while intro overlay is active
  useEffect(() => {
    if (!visible) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [visible]);

  // Build & run GSAP timeline once visible
  useEffect(() => {
    if (!visible || !rootRef.current) return;

    // Failsafe timer guarantees user is never trapped in the intro
    failsafeTimerRef.current = window.setTimeout(() => {
      finishIntro("complete");
    }, introMode === "reduced" ? 1800 : FAILSAFE_TIMEOUT_MS);

    if (introMode === "reduced") {
      // Calm, accessible short fade for prefers-reduced-motion
      const tl = gsap.timeline({
        onComplete: () => finishIntro("reduced"),
      });
      tl.fromTo(rootRef.current, { opacity: 0 }, { opacity: 1, duration: 0.25, ease: "power1.out" })
        .to(rootRef.current, { opacity: 1, duration: 0.55 })
        .to(rootRef.current, { opacity: 0, duration: 0.38, ease: "power1.inOut" });
      timelineRef.current = tl;

      return () => {
        tl.kill();
        if (failsafeTimerRef.current !== null) {
          window.clearTimeout(failsafeTimerRef.current);
          failsafeTimerRef.current = null;
        }
      };
    }

    // Record start timestamp for synchronized audio unlock if autoplay is blocked
    introStartPerfRef.current = performance.now();

    const portalZoomEl = portalZoomRef.current;

    // Prevent any duplicate timeline from surviving StrictMode/remounts
    if (timelineRef.current) {
      timelineRef.current.kill();
      timelineRef.current = null;
    }
    if (portalZoomEl) {
      gsap.killTweensOf(portalZoomEl);
    }

    // Attempt campus ambience audio immediately outside synchronous effect phase
    const audioStartTimer = window.setTimeout(() => {
      void startAudio({ userInitiated: false, reason: "initial" });
    }, 0);

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        defaults: { ease: "power2.out" },
        onComplete: () => finishIntro("complete"),
      });

      const iconEls = iconsLayerRef.current?.querySelectorAll("[data-eco-icon]") ?? [];
      const connectPaths = connectSvgRef.current?.querySelectorAll("[data-connect-path]") ?? [];
      const leafEls = fallingLeavesRef.current?.querySelectorAll("[data-falling-leaf]") ?? [];
      const steamEls = steamRef.current?.querySelectorAll("[data-steam]") ?? [];
      const sparkleEls = sparklesRef.current?.querySelectorAll("[data-sparkle]") ?? [];

      // Prepare SVG stroke-dashoffset for Scene 3 constellation lines
      connectPaths.forEach((node) => {
        const path = node as SVGPathElement;
        const len = path.getTotalLength?.() || 420;
        gsap.set(path, {
          strokeDasharray: len,
          strokeDashoffset: len,
          opacity: 0,
        });
      });

      if (introMode === "lightweight" || useFallbackImage) {
        // Lightweight fallback timeline for low-end mobile or asset fallback
        tl.fromTo(rootRef.current, { opacity: 0 }, { opacity: 1, duration: 0.45, ease: "power1.out" })
          .fromTo(
            fallbackWrapRef.current,
            { scale: 1.0, y: 8 },
            { scale: 1.08, y: -6, duration: 4.8, ease: "power1.inOut" },
            0,
          )
          .fromTo(
            glowRef.current,
            { opacity: 0, scale: 0.25 },
            { opacity: 0.96, scale: 2.8, duration: 1.05, ease: "power2.inOut" },
            4.9,
          )
          .call(() => fadeAudioTo(0, 950), undefined, 4.9)
          .to(rootRef.current, { opacity: 0, duration: 0.72, ease: "power2.inOut" }, 5.55);

        timelineRef.current = tl;
        return;
      }

      // =========================================================================
      // FULL 2.5D MULTI-LAYERED CINEMATIC TIMELINE (~6.9 seconds)
      // =========================================================================

      // Initial scene states
      gsap.set(cameraRef.current, { scale: 0.96, x: 0, y: 12 });
      gsap.set(skyRef.current, { scale: 1.08, x: 0, y: 0 });
      gsap.set(studentsRef.current, { scale: 0.96, y: 20, transformOrigin: "50% 85%" });
      gsap.set(deskRef.current, { scale: 1.03, y: 34, transformOrigin: "50% 100%" });
      gsap.set(foliageLeftRef.current, { x: -12, y: -6, rotate: -1.4, transformOrigin: "0% 0%" });
      gsap.set(foliageRightRef.current, { x: 12, y: -6, rotate: 1.4, transformOrigin: "100% 0%" });
      gsap.set(sunRef.current, { opacity: 0, scale: 0.9 });
      gsap.set(glowRef.current, { opacity: 0, scale: 0.14 });
      gsap.set(iconEls, { opacity: 0, scale: 0.45, y: 34 });
      gsap.set(cardFlyingLeftRef.current, { opacity: 0, scale: 0.72, x: 0, y: 0, rotate: -10 });
      gsap.set(cardFlyingRightRef.current, { opacity: 0, scale: 0.72, x: 0, y: 0, rotate: 12 });
      gsap.set(pulseRingRef.current, { opacity: 0, scale: 0.4, transformOrigin: "50% 50%" });
      gsap.set(sparkleEls, { opacity: 0, scale: 0, transformOrigin: "50% 50%" });
      gsap.set(badgeBrandRef.current, { opacity: 0, y: 10 });
      gsap.set([blinkCenterRef.current, blinkLeftGirlRef.current, blinkRightBoyRef.current], {
        opacity: 0,
      });

      // -------------------------------------------------------------------------
      // SCENE 1 — Entering the Campus (0.0s – 2.0s)
      // -------------------------------------------------------------------------
      tl.fromTo(rootRef.current, { opacity: 0 }, { opacity: 1, duration: 0.55, ease: "power1.out" }, 0)
        // Soft forward camera dolly across wide campus
        .to(cameraRef.current, { scale: 1.03, y: 0, duration: 2.1, ease: "power1.inOut" }, 0)
        // Background moves slower (convincing 2.5D depth)
        .to(skyRef.current, { scale: 1.02, y: 8, duration: 2.1, ease: "power1.inOut" }, 0)
        // Foreground desk slides closer with stronger parallax
        .to(deskRef.current, { scale: 1.05, y: 14, duration: 2.1, ease: "power1.inOut" }, 0)
        // Students come smoothly into focus depth
        .to(studentsRef.current, { scale: 1.0, y: 2, duration: 2.0, ease: "power2.out" }, 0.05)
        // Morning sunbeams fade in softly
        .to(sunRef.current, { opacity: 0.75, scale: 1.04, duration: 1.7, ease: "power1.out" }, 0.15)
        // Subtle CampusOS wordmark whisper bottom-left
        .to(badgeBrandRef.current, { opacity: 1, y: 0, duration: 0.7, ease: "power2.out" }, 0.55)
        // Framing branches sway gently in the breeze across the whole scene
        .to(
          foliageLeftRef.current,
          { x: 0, y: 0, rotate: 2.1, duration: 2.8, ease: "sine.inOut", yoyo: true, repeat: 1 },
          0,
        )
        .to(
          foliageRightRef.current,
          { x: 0, y: 0, rotate: -2.0, duration: 3.1, ease: "sine.inOut", yoyo: true, repeat: 1 },
          0,
        );

      // Drifting distant birds across upper warm sky
      if (birdsRef.current) {
        tl.fromTo(
          birdsRef.current,
          { x: -70, y: 16, opacity: 0 },
          { x: 160, y: -18, opacity: 0.65, duration: 5.2, ease: "none" },
          0.3,
        );
      }

      // Loose cartoon leaves drifting lazily from top branches
      leafEls.forEach((leaf, idx) => {
        tl.fromTo(
          leaf,
          { x: 0, y: -24, rotate: idx % 2 === 0 ? -25 : 20, opacity: 0 },
          {
            x: idx % 2 === 0 ? 78 + idx * 18 : -64 - idx * 14,
            y: 360 + idx * 42,
            rotate: idx % 2 === 0 ? 145 : -130,
            opacity: 0.9,
            duration: 4.9 - idx * 0.35,
            ease: "sine.inOut",
          },
          0.35 + idx * 0.55,
        ).to(leaf, { opacity: 0, duration: 0.6 }, 4.5 + idx * 0.25);
      });

      // Soft coffee steam wisps rising from foreground takeaway cup
      steamEls.forEach((wisp, idx) => {
        tl.fromTo(
          wisp,
          { y: 0, opacity: 0, scaleY: 0.7 },
          {
            y: -48,
            opacity: 0.45,
            scaleY: 1.15,
            duration: 2.3,
            ease: "sine.out",
            repeat: 2,
          },
          0.4 + idx * 0.45,
        );
      });

      // -------------------------------------------------------------------------
      // SCENE 2 — Campus Comes Alive (2.0s – 5.0s)
      // -------------------------------------------------------------------------
      // Gentle living sway/breathing on the student gathering
      tl.to(
        studentsRef.current,
        {
          y: -5,
          scale: 1.028,
          rotate: 0.35,
          duration: 1.5,
          ease: "sine.inOut",
          yoyo: true,
          repeat: 1,
        },
        2.0,
      )
        // Camera drifts slightly inward and rightward toward the central exchange
        .to(cameraRef.current, { scale: 1.11, x: -12, y: -8, duration: 2.9, ease: "sine.inOut" }, 2.0)
        // Stronger parallax shift on background & foreground desk
        .to(skyRef.current, { x: 18, y: 12, scale: 1.05, duration: 2.9, ease: "sine.inOut" }, 2.0)
        .to(deskRef.current, { x: -24, y: 24, scale: 1.08, duration: 2.9, ease: "sine.inOut" }, 2.0);

      // Subtle natural eye blinks (short 0.13s, staggered naturally across students)
      [
        { ref: blinkCenterRef.current, t: 2.35 },
        { ref: blinkLeftGirlRef.current, t: 2.95 },
        { ref: blinkRightBoyRef.current, t: 3.55 },
        { ref: blinkCenterRef.current, t: 4.3 },
      ].forEach(({ ref, t }) => {
        if (!ref) return;
        tl.to(ref, { opacity: 1, duration: 0.05, ease: "power1.in" }, t).to(
          ref,
          { opacity: 0, duration: 0.08, ease: "power1.out" },
          t + 0.09,
        );
      });

      // Floating ecosystem icons pop in gently along curved paths above students
      iconEls.forEach((icon, idx) => {
        const floatArcY = idx % 2 === 0 ? -18 : -11;
        const driftX = (idx - 2) * 8;
        tl.to(
          icon,
          {
            opacity: 1,
            scale: 1,
            y: 0,
            duration: 0.58,
            ease: "back.out(1.6)",
          },
          1.75 + idx * 0.14,
        ).to(
          icon,
          {
            x: driftX,
            y: floatArcY,
            rotate: idx % 2 === 0 ? 4 : -4,
            duration: 1.35,
            ease: "sine.inOut",
            yoyo: true,
            repeat: 1,
          },
          2.25 + idx * 0.12,
        );
      });

      // Proposal cards glide along gentle curved arcs toward the central clipboard
      if (cardFlyingLeftRef.current) {
        tl.to(
          cardFlyingLeftRef.current,
          { opacity: 1, scale: 0.96, duration: 0.35, ease: "back.out(1.5)" },
          2.55,
        )
          .to(
            cardFlyingLeftRef.current,
            {
              x: 165,
              y: 112,
              rotate: 6,
              scale: 0.8,
              duration: 1.15,
              ease: "power2.inOut",
            },
            2.75,
          )
          .to(cardFlyingLeftRef.current, { opacity: 0, scale: 0.45, duration: 0.25 }, 3.8);
      }

      if (cardFlyingRightRef.current) {
        tl.to(
          cardFlyingRightRef.current,
          { opacity: 1, scale: 0.96, duration: 0.35, ease: "back.out(1.5)" },
          2.9,
        )
          .to(
            cardFlyingRightRef.current,
            {
              x: -98,
              y: 92,
              rotate: -5,
              scale: 0.78,
              duration: 1.1,
              ease: "power2.inOut",
            },
            3.1,
          )
          .to(cardFlyingRightRef.current, { opacity: 0, scale: 0.45, duration: 0.25 }, 4.1);
      }

      // Accepted-bid lime-green pulse & comic sparkles around the clipboard checkmark
      tl.fromTo(
        pulseRingRef.current,
        { opacity: 0.95, scale: 0.45 },
        { opacity: 0, scale: 2.35, duration: 0.95, ease: "power2.out" },
        3.82,
      )
        .fromTo(
          pulseRingRef.current,
          { opacity: 0.85, scale: 0.5 },
          { opacity: 0, scale: 2.1, duration: 0.9, ease: "power2.out" },
          4.22,
        )
        .to(
          sparkleEls,
          { opacity: 1, scale: 1.15, duration: 0.34, stagger: 0.06, ease: "back.out(2)" },
          3.75,
        )
        .to(
          sparkleEls,
          { opacity: 0, scale: 0.4, duration: 0.42, stagger: 0.05, ease: "power2.in" },
          4.55,
        );

      // -------------------------------------------------------------------------
      // SCENE 3 — Clipboard Brand Reveal & Enter CampusOS (4.8s – 6.9s)
      // -------------------------------------------------------------------------
      // Initial states for focus vignette, wordmark highlight & razor-sharp vector portal
      gsap.set(focusVignetteRef.current, { opacity: 0 });
      gsap.set(wordmarkGlowRef.current, { opacity: 0 });
      gsap.set(portalOverlayRef.current, { opacity: 0, backgroundColor: "#FAF4E1" });
      gsap.set(portalBrandRef.current, { scale: 0.78, opacity: 0, y: 0 });
      gsap.set(portalZoomRef.current, { x: 0, y: 0, scale: 1, transformOrigin: "50% 50%" });

      // 4.8s–5.5s: Direct focus toward central student & gently highlight CampusOS branding
      tl.call(() => fadeAudioTo(0, 1600), undefined, 5.15)
        // Connect all 5 ecosystem icons with animated glowing lines converging on CampusOS wordmark
        .to(
          connectPaths,
          {
            opacity: 1,
            strokeDashoffset: 0,
            duration: 0.72,
            stagger: 0.06,
            ease: "power2.inOut",
          },
          4.75,
        )
        // Gently soften surrounding characters/scene while keeping central clipboard bright & crisp
        .to(focusVignetteRef.current, { opacity: 0.78, duration: 0.65, ease: "power2.out" }, 4.8)
        // Gentle lime-green highlight glow around the CampusOS wordmark on the clipboard
        .to(wordmarkGlowRef.current, { opacity: 0.65, duration: 0.55, ease: "power2.out" }, 4.85)
        // Subtle gentle nudge directing attention toward the central student
        .to(
          cameraRef.current,
          {
            scale: 1.24,
            x: -26,
            y: -26,
            duration: 0.7,
            ease: "power2.inOut",
          },
          4.8,
        )
        .to(iconEls, { opacity: 0.75, scale: 1.04, duration: 0.5, ease: "power2.out" }, 4.85)
        .to(badgeBrandRef.current, { opacity: 0, duration: 0.35 }, 4.9)

        // 5.5s–6.3s: Runtime-measured cinematic push straight into the CampusOS wordmark on the clipboard
        .call(
          () => {
            const zoomEl = portalZoomRef.current;
            const wmEl = wordmarkGroupRef.current;
            if (!zoomEl || !wmEl) return;

            const vw = window.innerWidth;
            const vh = window.innerHeight;
            const stageRect = zoomEl.getBoundingClientRect();
            const wmRect = wmEl.getBoundingClientRect();

            // Exact viewport-pixel center of the printed CampusOS wordmark
            const wmCx = wmRect.left + wmRect.width / 2;
            const wmCy = wmRect.top + wmRect.height / 2;
            const originX = wmCx - stageRect.left;
            const originY = wmCy - stageRect.top;

            // Compute scale needed so the clipboard paper fills the entire viewport cleanly
            const clipApproxW = Math.max(wmRect.width * 1.42, 48);
            const clipApproxH = Math.max(clipApproxW * 1.32, 64);
            const fillScale = Math.min(
              11.5,
              Math.max(4.6, Math.max(vw / clipApproxW, vh / clipApproxH) * 1.18),
            );

            // Pin transform origin exactly to the wordmark center, then dolly straight to viewport center
            gsap.set(zoomEl, { transformOrigin: `${originX}px ${originY}px` });
            gsap.to(zoomEl, {
              x: vw / 2 - wmCx,
              y: vh / 2 - wmCy,
              scale: fillScale,
              duration: 1.18,
              ease: "power2.inOut",
            });
          },
          undefined,
          5.48,
        )
        // Gently clear foreground edges during the clipboard push
        .to(deskRef.current, { opacity: 0, y: 80, duration: 0.55, ease: "power2.in" }, 5.48)
        .to(foliageLeftRef.current, { opacity: 0, duration: 0.45, ease: "power2.in" }, 5.48)
        .to(foliageRightRef.current, { opacity: 0, duration: 0.45, ease: "power2.in" }, 5.48)
        .to(iconEls, { opacity: 0, duration: 0.4, ease: "power2.in" }, 5.48)
        .to(connectPaths, { opacity: 0, duration: 0.4, ease: "power2.in" }, 5.48)
        .to(focusVignetteRef.current, { opacity: 0, duration: 0.5, ease: "power2.out" }, 5.6)

        // Seamless zero-pixelation cross-fade into crisp vector cream clipboard paper + CampusOS wordmark
        .to(portalOverlayRef.current, { opacity: 1, duration: 0.42, ease: "power2.inOut" }, 5.88)
        .to(
          portalBrandRef.current,
          { opacity: 1, scale: 1, duration: 0.42, ease: "power2.out" },
          5.88,
        )

        // 6.3s–6.9s: Cream paper blends smoothly into homepage off-white (#FAFAF8) while wordmark dissolves
        .to(
          portalOverlayRef.current,
          { backgroundColor: "#FAFAF8", duration: 0.55, ease: "power1.inOut" },
          6.22,
        )
        .to(
          portalBrandRef.current,
          { scale: 1.32, opacity: 0, duration: 0.52, ease: "power2.inOut" },
          6.28,
        )
        // Trigger staggered homepage reveal seamlessly underneath!
        .call(() => setRootIntroState("revealing"), undefined, 6.26)
        .to(
          rootRef.current,
          {
            opacity: 0,
            duration: 0.58,
            ease: "power2.inOut",
          },
          6.32,
        );

      timelineRef.current = tl;
    }, rootRef);

    return () => {
      window.clearTimeout(audioStartTimer);
      ctx.revert();
      if (timelineRef.current) {
        timelineRef.current.kill();
        timelineRef.current = null;
      }
      if (portalZoomEl) {
        gsap.killTweensOf(portalZoomEl);
      }
      if (failsafeTimerRef.current !== null) {
        window.clearTimeout(failsafeTimerRef.current);
        failsafeTimerRef.current = null;
      }
    };
  }, [fadeAudioTo, finishIntro, introMode, startAudio, useFallbackImage, visible]);

  // Clean up timers & audio when unmounted completely
  useEffect(() => {
    return () => {
      if (revealTimerRef.current !== null) {
        window.clearTimeout(revealTimerRef.current);
      }
      if (failsafeTimerRef.current !== null) {
        window.clearTimeout(failsafeTimerRef.current);
      }
      stopAndDisposeAudio(true);
    };
  }, [stopAndDisposeAudio]);

  const handleLayerError = useCallback(() => {
    failedLayersRef.current += 1;
    if (!assetFailTriggeredRef.current && failedLayersRef.current >= 1) {
      assetFailTriggeredRef.current = true;
      setUseFallbackImage(true);
    }
  }, []);

  const handleFallbackError = useCallback(() => {
    // Even fallback failed — immediately reveal homepage so user is never trapped
    finishIntro("error");
  }, [finishIntro]);

  if (!isHome) {
    return null;
  }

  return (
    <>
      {visible && (
        <div
          ref={rootRef}
          role="dialog"
          aria-modal="true"
          aria-label="CampusOS animated campus introduction"
          className="fixed inset-0 z-[100] overflow-hidden bg-[#FAF3E6] select-none"
          style={{ willChange: "opacity" }}
        >
          {/* Minimal Top-Right Controls: Speaker Icon & Skip Intro */}
          <div className="absolute top-4 right-4 z-50 flex items-center gap-2 sm:top-6 sm:right-6">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={
                audioStatus === "playing" ? "Mute campus ambience" : "Unmute campus ambience"
              }
              title={audioStatus === "playing" ? "Mute" : "Unmute"}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#171717]/15 bg-white/88 text-[#171717] shadow-sm backdrop-blur-md transition-colors hover:bg-white cursor-pointer"
            >
              {audioStatus === "playing" ? (
                <Volume2 className="h-4 w-4" />
              ) : (
                <VolumeX className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={() => finishIntro("skip")}
              aria-label="Skip campus intro"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#171717]/15 bg-white/88 px-3.5 text-xs font-semibold text-[#171717] shadow-sm backdrop-blur-md transition-colors hover:bg-white cursor-pointer"
            >
              <span>Skip intro</span>
              <kbd className="hidden rounded border border-[#171717]/15 bg-[#F4F3EF] px-1.5 py-0.5 text-[10px] font-medium text-[#57534E] sm:inline">
                Esc
              </kbd>
            </button>
          </div>

          {/* Subtle bottom-left brand pill */}
          {introMode === "full" && !useFallbackImage && (
            <div
              ref={badgeBrandRef}
              className="pointer-events-none absolute bottom-4 left-4 z-40 inline-flex items-center gap-2 rounded-full border border-[#171717]/15 bg-white/85 px-3 py-1.5 text-xs font-semibold text-[#171717] shadow-sm backdrop-blur-md sm:bottom-6 sm:left-6"
            >
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[#171717] bg-[#C8F36A] text-[10px] font-bold">
                C
              </span>
              <span>CampusOS</span>
            </div>
          )}

          {/* Subtle radial vignette softening outer characters during 4.8s–5.5s clipboard focus */}
          <div
            ref={focusVignetteRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-25 opacity-0"
            style={{
              background:
                "radial-gradient(ellipse 36% 44% at 54% 58%, rgba(250,244,225,0) 0%, rgba(250,244,225,0.28) 58%, rgba(23,23,23,0.32) 100%)",
              willChange: "opacity",
            }}
          />

          {/* Zero-pixelation vector cream paper portal transitioning seamlessly into #FAFAF8 homepage */}
          <div
            ref={portalOverlayRef}
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 z-35 flex items-center justify-center opacity-0"
            style={{ backgroundColor: "#FAF4E1", willChange: "opacity, background-color" }}
          >
            <div
              ref={portalBrandRef}
              className="flex flex-col items-center text-center"
              style={{ willChange: "transform, opacity" }}
            >
              {/* Crisp hand-drawn vector graduation cap matching the clipboard */}
              <svg viewBox="0 0 120 76" className="mb-2 h-16 w-24 sm:h-20 sm:w-32" aria-hidden="true">
                <path
                  d="M60 8L108 28L60 48L12 28L60 8Z"
                  fill="#C8F36A"
                  stroke="#171717"
                  strokeWidth="4.5"
                  strokeLinejoin="round"
                />
                <path
                  d="M32 37V56C32 61 45 66 60 66C75 66 88 61 88 56V37L60 49L32 37Z"
                  fill="#B4E34E"
                  stroke="#171717"
                  strokeWidth="4.2"
                  strokeLinejoin="round"
                />
                <path
                  d="M96 33V54"
                  stroke="#171717"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
                <path
                  d="M92 54H100L102 66H90L92 54Z"
                  fill="#C8F36A"
                  stroke="#171717"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
              </svg>
              <div className="text-5xl font-extrabold tracking-tight text-[#171717] sm:text-7xl">
                <span>Campus</span>
                <span
                  className="text-[#84C216]"
                  style={{ WebkitTextStroke: "1.5px #171717", paintOrder: "stroke fill" }}
                >
                  OS
                </span>
              </div>
              <p className="mt-2.5 text-sm font-semibold tracking-wide text-[#57534E] sm:text-base">
                Your campus. Connected.
              </p>
            </div>
          </div>

          {/* Soft lime-green transition glow (used by lightweight/fallback mode) */}
          <div
            ref={glowRef}
            aria-hidden="true"
            className="pointer-events-none absolute z-30 h-[56vmax] w-[56vmax] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-0"
            style={{
              left: "55.5%",
              top: "58%",
              background:
                "radial-gradient(circle, rgba(250,250,248,0.98) 0%, rgba(200,243,106,0.92) 34%, rgba(200,243,106,0.48) 60%, rgba(200,243,106,0) 78%)",
              willChange: "transform, opacity",
            }}
          />

          {/* Full 2.5D Layered Cinematic Scene */}
          {introMode === "full" && !useFallbackImage ? (
            <div
              className="relative flex h-full w-full items-center justify-center overflow-hidden"
              style={{ perspective: "1200px" }}
            >
              {/* Outer zoom wrapper pinned dynamically to the exact CampusOS wordmark center */}
              <div
                ref={portalZoomRef}
                className="relative flex h-full w-full items-center justify-center"
                style={{ willChange: "transform" }}
              >
              {/* Responsive 16:9 full-bleed artboard centered cleanly on both desktop & portrait mobile */}
              <div
                ref={cameraRef}
                className="relative aspect-[16/9] h-full min-w-[100%] shrink-0 sm:h-auto sm:min-h-full sm:w-full"
                style={{
                  transformStyle: "preserve-3d",
                  willChange: "transform",
                  transformOrigin: "55.5% 56%",
                }}
              >
                {/* Layer 1: Warm sunlit campus backdrop + clocktower + distant students */}
                <div
                  ref={skyRef}
                  className="absolute inset-0"
                  style={{ transform: "translateZ(-120px)", willChange: "transform" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={LAYER_ASSETS.sky}
                    alt=""
                    draggable={false}
                    onError={handleLayerError}
                    className="h-full w-full object-cover"
                  />
                </div>

                {/* Layer 2: Soft volumetric morning sunbeams & golden atmosphere */}
                <div
                  ref={sunRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 mix-blend-screen"
                  style={{
                    transform: "translateZ(-80px)",
                    background:
                      "radial-gradient(ellipse at 52% 16%, rgba(255,244,196,0.72) 0%, rgba(255,228,162,0.22) 38%, transparent 70%), linear-gradient(126deg, rgba(255,248,214,0.42) 0%, transparent 32%, rgba(200,243,106,0.12) 55%, transparent 75%)",
                    willChange: "opacity, transform",
                  }}
                />

                {/* Layer 3: Subtle gliding distant campus birds */}
                <svg
                  ref={birdsRef}
                  viewBox="0 0 1344 756"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  style={{ transform: "translateZ(-55px)" }}
                >
                  <g fill="none" stroke="#171717" strokeWidth="2.4" strokeLinecap="round" opacity="0.55">
                    <path d="M510 155 Q520 144 530 155 Q540 144 550 155" />
                    <path d="M558 134 Q566 126 574 134 Q582 126 590 134" />
                    <path d="M482 176 Q489 169 496 176 Q503 169 510 176" />
                  </g>
                </svg>

                {/* Layer 4: Main illustrated student gathering */}
                <div
                  ref={studentsRef}
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(-10px)", willChange: "transform" }}
                >
                  <div className="relative h-full w-full scale-[0.94] -translate-y-[3.2%]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={LAYER_ASSETS.students}
                      alt=""
                      draggable={false}
                      fetchPriority="high"
                      onError={handleLayerError}
                      className="h-full w-full object-contain object-bottom drop-shadow-[0_14px_24px_rgba(23,23,23,0.12)]"
                    />

                    {/* Pixel-aligned eye-blink overlays + accepted-bid pulse & sparkles */}
                    <svg
                      viewBox="0 0 1344 756"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      {/* Pixel-aligned eye-blink overlays + physically printed CampusOS clipboard branding */}
                      <g ref={blinkCenterRef}>
                        <ellipse cx="655" cy="250" rx="10" ry="8.5" fill="#FCD6B9" />
                        <path d="M645 251 Q655 256 665 251" stroke="#171717" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                        <ellipse cx="698" cy="244" rx="9" ry="8" fill="#FCD6B9" />
                        <path d="M689 245 Q698 250 707 245" stroke="#171717" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                      </g>

                      <g ref={blinkLeftGirlRef}>
                        <ellipse cx="192" cy="383" rx="9" ry="8" fill="#FCDAC0" />
                        <path d="M183 384 Q192 389 201 384" stroke="#171717" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                        <ellipse cx="237" cy="373" rx="8" ry="7.5" fill="#FCDAC0" />
                        <path d="M229 374 Q237 379 245 374" stroke="#171717" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                      </g>

                      <g ref={blinkRightBoyRef}>
                        <ellipse cx="1111" cy="317" rx="9" ry="8" fill="#DEA47B" />
                        <path d="M1102 318 Q1111 323 1120 318" stroke="#171717" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                        <ellipse cx="1154" cy="319" rx="8.5" ry="7.5" fill="#DEA47B" />
                        <path d="M1146 320 Q1154 325 1162 320" stroke="#171717" strokeWidth="2.4" fill="none" strokeLinecap="round" />
                      </g>

                      {/* Official CampusOS branding printed seamlessly inside the clipboard paper
                          (tucked strictly between left/right fingers, matched to paper tilt -1.3°) */}
                      <g
                        ref={wordmarkGroupRef}
                        data-campus-wordmark
                        transform="rotate(-1.3 760 530)"
                      >
                        {/* Seamless paper surface matching #FAF4E1 covering old generic bullet lines */}
                        <rect
                          x="715.5"
                          y="497"
                          width="89"
                          height="66"
                          rx="3"
                          fill="#FAF4E1"
                        />

                        {/* Gentle lime-green highlight glow activated during 4.8s–5.5s reveal */}
                        <rect
                          ref={wordmarkGlowRef}
                          x="715"
                          y="502"
                          width="90"
                          height="24"
                          rx="8"
                          fill="#C8F36A"
                          opacity="0"
                        />

                        {/* Printed CampusOS Wordmark — razor-sharp vector text at every zoom level */}
                        <text
                          x="760"
                          y="520"
                          textAnchor="middle"
                          fontFamily="var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif"
                          fontSize="16.4"
                          fontWeight="800"
                          letterSpacing="-0.5"
                        >
                          <tspan fill="#171717">Campus</tspan>
                          <tspan
                            fill="#84C216"
                            stroke="#171717"
                            strokeWidth="0.6"
                            paintOrder="stroke fill"
                          >
                            OS
                          </tspan>
                        </text>

                        {/* Small crisp tagline printed underneath */}
                        <text
                          x="760"
                          y="531"
                          textAnchor="middle"
                          fontFamily="var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif"
                          fontSize="5.6"
                          fontWeight="600"
                          fill="#57534E"
                          letterSpacing="0.05"
                        >
                          Your campus. Connected.
                        </text>

                        {/* Subtle hand-drawn checklist lines below branding */}
                        <rect x="724" y="540.5" width="4.4" height="4.4" rx="1.2" fill="#C8F36A" stroke="#171717" strokeWidth="1" />
                        <rect x="733" y="541.5" width="54" height="2.6" rx="1.3" fill="#171717" fillOpacity="0.72" />

                        <rect x="724" y="549.5" width="4.4" height="4.4" rx="1.2" fill="#C8F36A" stroke="#171717" strokeWidth="1" />
                        <rect x="733" y="550.5" width="46" height="2.6" rx="1.3" fill="#171717" fillOpacity="0.62" />

                        <rect x="724" y="558.5" width="4.4" height="4.4" rx="1.2" fill="#FFB066" stroke="#171717" strokeWidth="1" />
                        <rect x="733" y="559.5" width="36" height="2.6" rx="1.3" fill="#171717" fillOpacity="0.55" />
                      </g>

                      {/* Accepted-bid lime highlight ring around clipboard checkmark */}
                      <circle
                        ref={pulseRingRef}
                        cx={CHECKMARK_NATIVE.x}
                        cy={CHECKMARK_NATIVE.y}
                        r="26"
                        fill="none"
                        stroke="#C8F36A"
                        strokeWidth="6"
                      />

                      {/* Crisp hand-drawn comic sparkles around clipboard & accepted bid */}
                      <g ref={sparklesRef}>
                        <path
                          data-sparkle
                          d="M726 392 L714 366"
                          stroke="#F5B82E"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <path
                          data-sparkle
                          d="M756 382 L758 350"
                          stroke="#C8F36A"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <path
                          data-sparkle
                          d="M788 394 L806 370"
                          stroke="#F5B82E"
                          strokeWidth="6"
                          strokeLinecap="round"
                        />
                        <path
                          data-sparkle
                          d="M842 548 L854 536 M848 542 L836 530"
                          stroke="#C8F36A"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                        />
                        <circle data-sparkle cx="692" cy="442" r="6" fill="#C8F36A" stroke="#171717" strokeWidth="2" />
                        <circle data-sparkle cx="844" cy="472" r="5" fill="#FFB066" stroke="#171717" strokeWidth="2" />
                      </g>
                    </svg>
                  </div>
                </div>

                {/* Layer 5: Floating proposal cards flying toward central clipboard in Scene 2 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(20px)" }}
                >
                  <div
                    ref={cardFlyingLeftRef}
                    className="absolute flex h-[48px] w-[72px] items-center gap-1.5 rounded-xl border-[2.5px] border-[#171717] bg-[#C8F36A] px-2 shadow-[0_6px_14px_rgba(23,23,23,0.18)]"
                    style={{ left: "34%", top: "29%", willChange: "transform, opacity" }}
                  >
                    <span className="h-5 w-5 shrink-0 rounded-full border-2 border-[#171717] bg-[#FFFDF6]" />
                    <span className="flex flex-1 flex-col gap-1">
                      <span className="h-1.5 w-full rounded bg-[#171717]" />
                      <span className="h-1.5 w-3/4 rounded bg-[#171717]/60" />
                    </span>
                  </div>

                  <div
                    ref={cardFlyingRightRef}
                    className="absolute flex h-[46px] w-[68px] items-center gap-1.5 rounded-xl border-[2.5px] border-[#171717] bg-[#FFB066] px-2 shadow-[0_6px_14px_rgba(23,23,23,0.18)]"
                    style={{ left: "58%", top: "32%", willChange: "transform, opacity" }}
                  >
                    <span className="h-5 w-5 shrink-0 rounded-full border-2 border-[#171717] bg-[#FFFDF6]" />
                    <span className="flex flex-1 flex-col gap-1">
                      <span className="h-1.5 w-full rounded bg-[#171717]" />
                      <span className="h-1.5 w-2/3 rounded bg-[#171717]/60" />
                    </span>
                  </div>
                </div>

                {/* Layer 6: Animated constellation connecting lines (Scene 3) */}
                <svg
                  ref={connectSvgRef}
                  viewBox="0 0 1344 756"
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                  style={{ transform: "translateZ(35px)" }}
                >
                  {/* Curved outer arc linking all 5 ecosystem icons */}
                  <path
                    data-connect-path
                    d="M255 155 Q440 86 672 96 T1092 162"
                    fill="none"
                    stroke="#171717"
                    strokeWidth="4"
                    strokeLinecap="round"
                  />
                  {/* Glowing lime-green convergence paths from icons into the CampusOS wordmark */}
                  <path
                    data-connect-path
                    d={`M255 162 Q430 290 ${WORDMARK_STAGE.x} ${WORDMARK_STAGE.y}`}
                    fill="none"
                    stroke="#C8F36A"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <path
                    data-connect-path
                    d={`M438 122 Q565 270 ${WORDMARK_STAGE.x} ${WORDMARK_STAGE.y}`}
                    fill="none"
                    stroke="#C8F36A"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <path
                    data-connect-path
                    d={`M672 110 Q712 260 ${WORDMARK_STAGE.x} ${WORDMARK_STAGE.y}`}
                    fill="none"
                    stroke="#C8F36A"
                    strokeWidth="5"
                    strokeLinecap="round"
                  />
                  <path
                    data-connect-path
                    d={`M900 124 Q840 278 ${WORDMARK_STAGE.x} ${WORDMARK_STAGE.y}`}
                    fill="none"
                    stroke="#C8F36A"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                  <path
                    data-connect-path
                    d={`M1092 168 Q940 315 ${WORDMARK_STAGE.x} ${WORDMARK_STAGE.y}`}
                    fill="none"
                    stroke="#C8F36A"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                  />
                </svg>

                {/* Layer 7: Crisp hand-drawn floating ecosystem icon stickers */}
                <div
                  ref={iconsLayerRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(50px)" }}
                >
                  {FLOATING_ICONS.map(({ id, x, y, rotate, Component }) => (
                    <div
                      key={id}
                      data-eco-icon
                      className="absolute h-[5.8vw] max-h-[82px] min-h-[46px] w-[5.8vw] max-w-[82px] min-w-[46px] drop-shadow-[0_10px_18px_rgba(23,23,23,0.16)]"
                      style={{
                        left: `${(x / 1344) * 100}%`,
                        top: `${(y / 756) * 100}%`,
                        transform: `rotate(${rotate}deg)`,
                        willChange: "transform, opacity",
                      }}
                    >
                      <Component />
                    </div>
                  ))}
                </div>

                {/* Layer 8: Foreground wooden study desk, books, coffee cup, laptops & plants */}
                <div
                  ref={deskRef}
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(80px)", willChange: "transform" }}
                >
                  <div className="relative h-full w-full translate-y-[9.8%] scale-[1.03]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={LAYER_ASSETS.desk}
                      alt=""
                      draggable={false}
                      onError={handleLayerError}
                      className="h-full w-full object-contain object-bottom drop-shadow-[0_-6px_18px_rgba(23,23,23,0.08)]"
                    />

                    {/* Subtle rising coffee steam wisps */}
                    <svg
                      viewBox="0 0 1344 756"
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    >
                      <g
                        ref={steamRef}
                        fill="none"
                        stroke="#FFFDF6"
                        strokeWidth="4.5"
                        strokeLinecap="round"
                      >
                        <path data-steam d="M336 602 C326 582 346 566 334 544" />
                        <path data-steam d="M354 600 C366 578 344 560 356 538" />
                        <path data-steam d="M345 594 C338 574 358 556 346 532" />
                      </g>
                    </svg>
                  </div>
                </div>

                {/* Layer 9: Independent swaying top tree branches & drifting leaves (overscaled to prevent corner gaps) */}
                <div
                  ref={foliageLeftRef}
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(115px)", willChange: "transform" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={LAYER_ASSETS.foliageLeft}
                    alt=""
                    draggable={false}
                    onError={handleLayerError}
                    className="h-full w-full origin-top-left -translate-x-[3%] -translate-y-[3%] scale-[1.12] object-cover object-left-top"
                  />
                </div>

                <div
                  ref={foliageRightRef}
                  className="pointer-events-none absolute inset-0"
                  style={{ transform: "translateZ(115px)", willChange: "transform" }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={LAYER_ASSETS.foliageRight}
                    alt=""
                    draggable={false}
                    onError={handleLayerError}
                    className="h-full w-full origin-top-right translate-x-[3%] -translate-y-[3%] scale-[1.12] object-cover object-right-top"
                  />
                </div>

                <div
                  ref={fallingLeavesRef}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  style={{ transform: "translateZ(130px)" }}
                >
                  {[
                    { left: "18%", top: "10%", fill: "#C8F36A" },
                    { left: "32%", top: "6%", fill: "#9ECF3A" },
                    { left: "70%", top: "8%", fill: "#C8F36A" },
                    { left: "82%", top: "12%", fill: "#88BA2D" },
                  ].map((leaf, i) => (
                    <svg
                      key={i}
                      data-falling-leaf
                      viewBox="0 0 28 18"
                      className="absolute h-4 w-6 drop-shadow-sm"
                      style={{ left: leaf.left, top: leaf.top, willChange: "transform, opacity" }}
                    >
                      <path
                        d="M2 12 C6 2 18 1 26 6 C21 15 10 17 2 12Z"
                        fill={leaf.fill}
                        stroke="#171717"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      <path d="M5 11 Q14 9 23 7" stroke="#171717" strokeWidth="1.5" fill="none" />
                    </svg>
                  ))}
                </div>
              </div>
              </div>
            </div>
          ) : (
            /* Lightweight / Reduced-Motion / Error Fallback using clean full illustration */
            <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#FAF3E6]">
              <div
                ref={fallbackWrapRef}
                className="relative h-full w-full"
                style={{ willChange: "transform" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={LAYER_ASSETS.fallback}
                  alt="Illustrated college campus with students collaborating"
                  draggable={false}
                  onError={handleFallbackError}
                  className="h-full w-full object-cover object-center"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
