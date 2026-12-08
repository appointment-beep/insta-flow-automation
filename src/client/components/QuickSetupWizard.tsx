import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Instagram,
  Link2,
  Play,
  Rocket,
  Shield,
  Sparkles,
} from "lucide-react";
import type { AuthUser, PublicSettings } from "../../shared/types";
import { api } from "../api";
import { MediaPicker } from "./MediaPicker";

interface QuickSetupWizardProps {
  user: AuthUser;
  settings: PublicSettings;
  onUpdated: () => Promise<void>;
  onFinishToOverview: () => void;
}

export function QuickSetupWizard({
  user,
  settings,
  onUpdated,
  onFinishToOverview,
}: QuickSetupWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(
    settings.igAccessTokenConfigured ? 2 : 1
  );
  const [connecting, setConnecting] = useState(false);
  const [ctaUrl, setCtaUrl] = useState("https://example.com/guide");
  const [targetMediaId, setTargetMediaId] = useState("*");
  const [targetMediaLabel, setTargetMediaLabel] = useState("Any Post / Reel");
  const [simResult, setSimResult] = useState<string | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // One-time Owner OAuth activation state (only visible to platform admin if not yet configured)
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [metaAppId, setMetaAppId] = useState("");
  const [metaAppSecret, setMetaAppSecret] = useState("");
  const [oauthRedirectUri, setOauthRedirectUri] = useState("");
  const [savingAdminOAuth, setSavingAdminOAuth] = useState(false);

  useEffect(() => {
    if (user.role === "admin" && !settings.oauthAvailable) {
      api
        .getPlatformOAuth()
        .then((res) => {
          setMetaAppId(res.metaAppId);
          setOauthRedirectUri(res.oauthRedirectUri);
        })
        .catch(() => undefined);
    }
  }, [user.role, settings.oauthAvailable]);

  async function handleLoginWithInstagram() {
    setError(null);
    setNotice(null);
    setConnecting(true);
    try {
      const { url } = await api.startInstagramOAuth();
      window.location.href = url;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not start Login with Instagram."
      );
      if (user.role === "admin") {
        setShowAdminSetup(true);
      }
      setConnecting(false);
    }
  }

  async function handleSaveAdminOAuth() {
    setSavingAdminOAuth(true);
    setError(null);
    try {
      await api.updatePlatformOAuth({
        metaAppId,
        metaAppSecret,
      });
      setNotice(
        "Login with Instagram is now active for you and all your customers! Click 'Login with Instagram' above."
      );
      setShowAdminSetup(false);
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save Meta App details");
    } finally {
      setSavingAdminOAuth(false);
    }
  }

  async function handleSaveTargetAndContinue() {
    setError(null);
    setFinishing(true);
    try {
      await api.completeOnboarding({
        goLive: false,
        ctaUrl,
        targetMediaId,
        targetMediaLabel,
      });
      await onUpdated();
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your setup");
    } finally {
      setFinishing(false);
    }
  }

  async function handleTestSimulation() {
    setSimRunning(true);
    setError(null);
    try {
      const { log } = await api.simulate({
        eventType: "comment",
        username: "new_follower",
        text: "Please send me the guide!",
        mediaId: targetMediaId && targetMediaId !== "*" ? targetMediaId : undefined,
        bypassCooldown: true,
      });
      setSimResult(
        `Matched "${log.ruleName}" -> Public Reply: "${log.publicReplyText}" | DM: "${log.dmSentText}"`
      );
      await onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Test simulation failed");
    } finally {
      setSimRunning(false);
    }
  }

  async function handleFinish(goLive: boolean) {
    setFinishing(true);
    setError(null);
    try {
      await api.completeOnboarding({
        goLive,
        ctaUrl,
        targetMediaId,
        targetMediaLabel,
      });
      await onUpdated();
      onFinishToOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to complete setup");
    } finally {
      setFinishing(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 3-Step Progress Header */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { num: 1, title: "1. Login with Instagram", sub: "1-click account connect" },
          { num: 2, title: "2. Choose Reel/Post & Link", sub: "All posts or a specific Reel" },
          { num: 3, title: "3. Test & Go Live", sub: "Try it before turning on" },
        ].map((item) => {
          const active = step === item.num;
          const done = step > item.num;
          return (
            <button
              key={item.num}
              type="button"
              onClick={() => setStep(item.num as 1 | 2 | 3)}
              className={`flex items-center gap-3 rounded-2xl border p-4 text-left transition ${
                active
                  ? "border-fuchsia-500/60 bg-fuchsia-500/10"
                  : done
                  ? "border-emerald-500/30 bg-emerald-500/5"
                  : "border-slate-800 bg-slate-900/50"
              }`}
            >
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                  done
                    ? "bg-emerald-500 text-slate-950"
                    : active
                    ? "bg-fuchsia-500 text-white"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {done ? <CheckCircle2 className="h-4 w-4" /> : item.num}
              </div>
              <div>
                <div className="text-sm font-semibold text-white">{item.title}</div>
                <div className="text-xs text-slate-400">{item.sub}</div>
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {/* STEP 1: Direct Login with Instagram */}
      {step === 1 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 sm:p-8">
          <div className="mx-auto max-w-xl text-center">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 via-fuchsia-500 to-violet-600 text-white shadow-xl shadow-fuchsia-950/50">
              <Instagram className="h-7 w-7" />
            </div>

            <h2 className="text-xl font-bold text-white">
              {settings.igAccessTokenConfigured
                ? `Connected as @${settings.igUsername || "Instagram"}`
                : "Connect your Instagram in one click"}
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-400 sm:text-sm">
              No tokens or developer setup needed. Just sign in with your Instagram
              Business or Creator account and InstaFlow handles everything automatically.
            </p>

            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleLoginWithInstagram()}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-fuchsia-950/50 transition hover:brightness-110 disabled:opacity-60 sm:w-auto"
              >
                <Instagram className="h-4 w-4" />
                {connecting
                  ? "Opening Instagram..."
                  : settings.igAccessTokenConfigured
                  ? "Reconnect / Switch Instagram Account"
                  : "Login with Instagram"}
              </button>

              {settings.igAccessTokenConfigured ? (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:brightness-110 sm:w-auto"
                >
                  Continue <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950 px-5 py-3 text-xs font-medium text-slate-300 transition hover:bg-slate-800 sm:w-auto"
                >
                  Try Demo Mode first <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {user.role === "admin" && !settings.oauthAvailable && (
              <div className="mt-6 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-left">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                    <Shield className="h-4 w-4" />
                    Platform Owner: Enable 1-Click Instagram Login (One-Time Setup)
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAdminSetup((v) => !v)}
                    className="text-xs font-semibold text-amber-200 underline"
                  >
                    {showAdminSetup ? "Hide" : "Configure Now"}
                  </button>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  Only you (the SaaS owner) enter the numeric{" "}
                  <strong>Meta Developer App ID</strong> and{" "}
                  <strong>App Secret</strong> from{" "}
                  <code className="text-amber-200">developers.facebook.com</code> once (not
                  your Instagram email/password).
                </p>

                {showAdminSetup && (
                  <div className="mt-4 space-y-3 border-t border-amber-500/20 pt-3">
                    {oauthRedirectUri && (
                      <div className="rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 text-[11px] text-slate-300">
                        Add this Redirect URI in Meta App → Instagram Login:{" "}
                        <code className="block truncate pt-1 text-fuchsia-300">
                          {oauthRedirectUri}
                        </code>
                      </div>
                    )}
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        value={metaAppId}
                        onChange={(e) => setMetaAppId(e.target.value)}
                        placeholder="Numeric Meta App ID (e.g. 123456789012345)"
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      />
                      <input
                        type="password"
                        value={metaAppSecret}
                        onChange={(e) => setMetaAppSecret(e.target.value)}
                        placeholder="Meta App Secret (from Meta Developer Portal)"
                        className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={savingAdminOAuth || !metaAppId.trim() || !metaAppSecret.trim()}
                      onClick={() => void handleSaveAdminOAuth()}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:brightness-110 disabled:opacity-50"
                    >
                      {savingAdminOAuth ? "Saving..." : "Activate Login with Instagram"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 2: Specific Reel / Post + Destination Link */}
      {step === 2 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center gap-2 text-fuchsia-300">
            <Link2 className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Choose Reel / Post &amp; Link
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            Which Reel or Post should send your automated DM?
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Run on every post or target one specific Reel/Post. When someone comments{" "}
            <code className="text-amber-300">guide</code>,{" "}
            <code className="text-amber-300">link</code>, or{" "}
            <code className="text-amber-300">send</code>, InstaFlow replies and DMs your link.
          </p>

          <div className="mt-5 max-w-2xl space-y-4">
            <MediaPicker
              targetMediaId={targetMediaId}
              targetMediaLabel={targetMediaLabel}
              onChange={(id, label) => {
                setTargetMediaId(id);
                setTargetMediaLabel(label);
              }}
            />

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Your Destination Link (Lead magnet, WhatsApp, Booking, or Store URL)
              </label>
              <input
                type="url"
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                placeholder="https://yourwebsite.com/offer"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                disabled={finishing}
                onClick={() => void handleSaveTargetAndContinue()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                Save &amp; Continue <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center gap-2 text-emerald-300">
            <Sparkles className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Ready to Launch
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            Run a 1-click test, then start automating
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Targeting:{" "}
            <strong className="text-slate-200">{targetMediaLabel}</strong>. Test how
            InstaFlow responds right now before going live.
          </p>

          <div className="mt-5 space-y-4">
            <button
              type="button"
              disabled={simRunning}
              onClick={() => void handleTestSimulation()}
              className="inline-flex items-center gap-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-500/15 px-4 py-2.5 text-sm font-semibold text-fuchsia-200 transition hover:bg-fuchsia-500/25"
            >
              <Play className="h-4 w-4" />
              {simRunning ? "Testing..." : 'Test Comment "guide" Now'}
            </button>

            {simResult && (
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
                {simResult}
              </div>
            )}

            <div className="flex flex-wrap gap-3 border-t border-slate-800 pt-5">
              {settings.igAccessTokenConfigured ? (
                <button
                  type="button"
                  disabled={finishing}
                  onClick={() => void handleFinish(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:brightness-110"
                >
                  <Rocket className="h-4 w-4" />
                  Finish &amp; Go Live
                </button>
              ) : null}

              <button
                type="button"
                disabled={finishing}
                onClick={() => void handleFinish(false)}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110"
              >
                Finish in Safe Test Mode <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
