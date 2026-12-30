"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, MotionConfig } from "framer-motion";
import { RegulatedNotices } from "@/components/compliance/StateHealthNotices";
import { CreditsSheet } from "@/components/nav/CreditsSheet";
import {
  IncomingTextBanner,
  type IncomingText,
} from "@/components/nav/IncomingTextBanner";
import { NavDock, type DockTarget } from "@/components/nav/NavDock";
import { EpisodePlayer } from "@/components/player/EpisodePlayer";
import { RoleplayDrawer } from "@/components/roleplay/RoleplayDrawer";
import { FantasyDirectorDrawer } from "@/components/fantasy/FantasyDirectorDrawer";
import { siteConfig } from "@/config/siteConfig";
import { filterViewerName } from "@/config/compliance";
import {
  captureAttributionInBrowser,
  readStoredAttribution,
} from "@/lib/attribution";
import { trackFunnelEventClient } from "@/lib/funnelAnalytics";
import { inWorldError } from "@/lib/inWorldCopy";
import { confirmAge } from "@/lib/ageClient";
import {
  HANDOFF_BANNER_DELAY_MS,
  isHandoffChoice,
} from "@/lib/phonePresence";
import { armPresenceFx, messageLandFeedback } from "@/lib/presenceFx";

type BootSession = {
  sessionId: string;
  displayName: string;
  phoneticKey: string;
};

type PreviewVariant = {
  phoneticKey: string;
  label: string;
  previewUrl: string;
};

type HandoffContext = {
  persona: "hotel_stranger" | "executive_suite" | "forbidden_ex";
  label: string;
};

/**
 * Velvet-noir shell over the fixed stage: entrance threshold (name + 18+) →
 * EpisodePlayer, one floating dock, and bottom-sheet drawers.
 */
export function HomeExperience() {
  const [nameInput, setNameInput] = useState("");
  const [session, setSession] = useState<BootSession | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [roleplayOpen, setRoleplayOpen] = useState(false);
  const [fantasyOpen, setFantasyOpen] = useState(false);
  const [booting, setBooting] = useState(false);
  const [creditsOpen, setCreditsOpen] = useState(false);
  const [variants, setVariants] = useState<PreviewVariant[]>([]);
  const [selectedPhonetic, setSelectedPhonetic] = useState<string | null>(null);
  const [banner, setBanner] = useState<IncomingText | null>(null);
  const [handoff, setHandoff] = useState<HandoffContext | null>(null);
  const handoffTimer = useRef<number | null>(null);
  const pendingHandoff = useRef<HandoffContext | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    armPresenceFx();
  }, []);

  useEffect(
    () => () => {
      if (handoffTimer.current) window.clearTimeout(handoffTimer.current);
    },
    [],
  );

  useEffect(() => {
    captureAttributionInBrowser(window.location.search);
    let restored: BootSession | null = null;
    const saved = window.sessionStorage.getItem("ah_session");
    if (saved) {
      try {
        restored = JSON.parse(saved) as BootSession;
        setSession(restored);
      } catch {
        window.sessionStorage.removeItem("ah_session");
      }
    }

    // Auto-verify returning Stripe Checkout (`/?stripe_checkout=cs_...`).
    const params = new URLSearchParams(window.location.search);
    const stripeCs = params.get("stripe_checkout");
    if (stripeCs && restored?.sessionId) {
      params.delete("stripe_checkout");
      const qs = params.toString();
      window.history.replaceState(
        {},
        "",
        `${window.location.pathname}${qs ? `?${qs}` : ""}${window.location.hash}`,
      );
      const sid = restored.sessionId;
      void (async () => {
        try {
          const res = await fetch("/api/checkout/stripe/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId: sid,
              checkoutSessionId: stripeCs,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            unlocked?: boolean;
          };
          if (data.ok && data.unlocked) {
            setBanner({
              id: `stripe_${stripeCs}`,
              from: "Elena",
              preview: "The Room 412 Key is yours. Come inside — I saved your glass.",
            });
            messageLandFeedback();
          }
        } catch {
          /* webhook will still unlock server-side */
        }
      })();
    }
  }, []);

  useEffect(() => {
    const q = nameInput.trim();
    if (q.length < 2) {
      setVariants([]);
      setSelectedPhonetic(null);
      return;
    }
    const handle = window.setTimeout(() => {
      void (async () => {
        try {
          const res = await fetch(
            `/api/names/preview?name=${encodeURIComponent(q)}`,
          );
          const data = (await res.json()) as {
            ok: boolean;
            variants?: PreviewVariant[];
          };
          if (data.ok && data.variants?.length) {
            setVariants(data.variants);
            setSelectedPhonetic(data.variants[0]?.phoneticKey ?? null);
          } else {
            setVariants([]);
            setSelectedPhonetic(null);
          }
        } catch {
          setVariants([]);
        }
      })();
    }, 250);
    return () => window.clearTimeout(handle);
  }, [nameInput]);

  async function playPreview(url: string, phoneticKey?: string) {
    trackFunnelEventClient("name_preview_played", {
      sessionKey: session?.sessionId ?? null,
      meta: {
        phoneticKey: phoneticKey ?? "unknown",
      },
    });
    try {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current.currentTime = 0;
      }
      const audio = new Audio(url);
      audio.volume = 0.9;
      previewAudioRef.current = audio;
      await audio.play();
    } catch {
      /* stem may 404 for unbaked keys */
    }
  }

  async function startSession() {
    setBootError(null);
    const filtered = filterViewerName(nameInput);
    if (!filtered.ok) {
      setBootError(`Name rejected (${filtered.reason}). Try another first name.`);
      return;
    }
    setBooting(true);
    try {
      const attrs = readStoredAttribution();
      const phoneticKey =
        selectedPhonetic || filtered.normalized.toLowerCase();
      const res = await fetch("/api/playback/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: filtered.normalized,
          phoneticKey,
          ttsSpelling: filtered.normalized,
          referredByCode: attrs.referredByCode,
          utmSource: attrs.utmSource,
        }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        error?: string;
        session?: {
          sessionId: string;
          displayName: string;
          phoneticKey: string;
        };
      };
      if (!data.ok || !data.session) {
        setBootError(inWorldError(data.error ?? "session_failed"));
        return;
      }
      const boot: BootSession = {
        sessionId: data.session.sessionId,
        displayName: data.session.displayName,
        phoneticKey: data.session.phoneticKey,
      };
      // 18+ is confirmed at the door, so verified guests never hit a mid-story
      // modal. A failure here just leaves the standalone modal as the fallback.
      await confirmAge(boot.sessionId);
      window.sessionStorage.setItem("ah_session", JSON.stringify(boot));
      setSession(boot);
    } finally {
      setBooting(false);
    }
  }

  const dockActive: DockTarget = roleplayOpen
    ? "phone"
    : fantasyOpen
      ? "fantasy"
      : creditsOpen
        ? "credits"
        : "story";

  function selectDock(target: DockTarget) {
    setRoleplayOpen(target === "phone");
    setFantasyOpen(target === "fantasy");
    setCreditsOpen(target === "credits");
    if (target === "story") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  /**
   * Story → Phone: a whitelisted video choice ("Take the key") asks the server
   * to write Elena's text into the thread (age-gated server-side, free), then
   * an incoming-text banner lands once the cut has played. Tapping it opens
   * the Phone with the story context.
   */
  const handleStoryChoice = useCallback(
    (choiceId: string) => {
      if (!session || !isHandoffChoice(choiceId) || roleplayOpen) return;
      void (async () => {
        try {
          const res = await fetch("/api/roleplay/handoff", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: session.sessionId, choiceId }),
          });
          const data = (await res.json()) as {
            ok: boolean;
            message?: { id: string; content: string };
            context?: HandoffContext;
          };
          if (!data.ok || !data.message || !data.context) return;
          const { message, context } = data;
          if (handoffTimer.current) window.clearTimeout(handoffTimer.current);
          handoffTimer.current = window.setTimeout(() => {
            pendingHandoff.current = context;
            setBanner({ id: message.id, from: "Elena", preview: message.content });
            messageLandFeedback();
          }, HANDOFF_BANNER_DELAY_MS);
        } catch {
          /* the Phone dock item still works; the banner is a bonus */
        }
      })();
    },
    [session, roleplayOpen],
  );

  const openPhoneFromBanner = useCallback(() => {
    setHandoff(pendingHandoff.current);
    setBanner(null);
    setFantasyOpen(false);
    setCreditsOpen(false);
    setRoleplayOpen(true);
  }, []);

  const dismissBanner = useCallback(() => setBanner(null), []);

  const inputClass =
    "w-full rounded-2xl border border-[rgba(232,184,125,0.2)] bg-[rgba(6,3,8,0.55)] px-4 py-3 text-[0.95rem] lg:py-3.5 text-[#f6ecdf] outline-none transition placeholder:text-[rgba(244,236,228,0.32)] focus:border-[rgba(232,184,125,0.65)] focus:shadow-[0_0_0_3px_rgba(232,184,125,0.12)]";

  return (
    <MotionConfig reducedMotion="user">
      {!session ? (
        <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[460px] flex-col justify-between px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-4 lg:ml-[7vw] lg:justify-center lg:py-12 lg:mr-auto">
          <motion.div
            className="text-center lg:mb-8"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
          >
            <span
              className="inline-flex items-center gap-2 rounded-full border border-[rgba(232,184,125,0.2)] bg-[rgba(6,3,8,0.4)] px-3 py-1 text-[10.5px] uppercase tracking-[0.2em] text-[rgba(244,236,228,0.62)] backdrop-blur-md"
              data-testid="entrance-badge"
            >
              <span className="font-semibold text-[#e8b87d]">
                {siteConfig.compliance.viewerMinimumAge}+
              </span>
              <span aria-hidden className="h-2.5 w-px bg-[rgba(232,184,125,0.35)]" />
              AI-generated fiction
            </span>
            <h1 className="hush-display mt-2.5 text-[clamp(2.5rem,11vw,3.2rem)] italic leading-[0.9] lg:mt-6 lg:text-[clamp(3.6rem,17vw,5.4rem)]">
              Hush <span className="text-[#e8b87d]">412</span>
            </h1>
            <p className="hush-eyebrow mt-2 lg:mt-4">{siteConfig.studio.tagline}</p>
          </motion.div>

          <div className="lg:contents">
          <motion.section
            className="hush-glass space-y-2.5 rounded-[1.5rem] p-4 lg:space-y-4 lg:rounded-[1.75rem] lg:p-5"
            initial={{ opacity: 0, y: 26 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.9, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            aria-label="Enter"
          >
            <div>
              <h2 className="hush-display text-[1.35rem] italic leading-tight lg:text-[1.75rem]">
                Who’s knocking?
              </h2>
              <p className="mt-0.5 text-[12.5px] text-[rgba(244,236,228,0.62)] lg:mt-1 lg:text-[13px]">
                Elena will say your name.
                {variants.length > 0 ? " Tap a pill to hear how." : null}
              </p>
            </div>
            <input
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="First name"
              aria-label="First name"
              autoComplete="given-name"
              className={inputClass}
              onKeyDown={(e) => {
                if (e.key === "Enter") void startSession();
              }}
            />
            {variants.length ? (
              <div className="flex flex-wrap gap-1.5 lg:gap-2">
                {variants.map((v) => (
                  <button
                    key={v.phoneticKey}
                    type="button"
                    className="ah-name-pill"
                    data-selected={
                      selectedPhonetic === v.phoneticKey ? "true" : "false"
                    }
                    onClick={() => {
                      setSelectedPhonetic(v.phoneticKey);
                      void playPreview(v.previewUrl, v.phoneticKey);
                    }}
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            ) : null}
            <button
              type="button"
              disabled={booting || !nameInput.trim()}
              onClick={() => void startSession()}
              className="hush-btn hush-btn--primary hush-beam w-full py-3.5 lg:py-4"
            >
              {booting ? "Opening Room 412…" : "Enter Room 412 (18+)"}
            </button>
            <p className="text-center text-[10.5px] leading-snug text-[rgba(244,236,228,0.58)] lg:text-[11px] lg:text-[rgba(244,236,228,0.42)]">
              By entering you confirm you are {siteConfig.compliance.viewerMinimumAge} or older.
              Every character is a fictional adult; voices and imagery are
              AI-generated.
            </p>
            {bootError ? (
              <p role="alert" className="text-sm text-[#ff8fa5]">
                {bootError}
              </p>
            ) : null}
          </motion.section>

          <div className="mt-3 empty:hidden lg:mt-6">
            <RegulatedNotices variant="landing" />
          </div>
          </div>
        </div>
      ) : (
        <div className="relative mx-auto flex min-h-[100dvh] w-full max-w-[440px] flex-col px-4 pb-36 pt-5 lg:ml-[7vw] lg:mr-auto">
          <EpisodePlayer
            sessionId={session.sessionId}
            displayName={session.displayName}
            onChoice={handleStoryChoice}
          />
          <div className="mt-5 empty:hidden">
            <RegulatedNotices variant="landing" />
          </div>
        </div>
      )}

      {session ? (
        <>
          <NavDock active={dockActive} onSelect={selectDock} />
          <IncomingTextBanner
            message={roleplayOpen ? null : banner}
            onOpen={openPhoneFromBanner}
            onDismiss={dismissBanner}
          />
          <RoleplayDrawer
            open={roleplayOpen}
            onClose={() => {
              setRoleplayOpen(false);
              setHandoff(null);
            }}
            sessionId={session.sessionId}
            handoff={handoff}
          />
          <FantasyDirectorDrawer
            open={fantasyOpen}
            onClose={() => setFantasyOpen(false)}
            sessionId={session.sessionId}
            chosenName={session.displayName}
            phoneticKey={session.phoneticKey}
          />
          <CreditsSheet
            open={creditsOpen}
            onClose={() => setCreditsOpen(false)}
            sessionId={session.sessionId}
          />
        </>
      ) : null}
    </MotionConfig>
  );
}
