import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Instagram,
  Link2,
  Play,
  Rocket,
  Sparkles,
} from "lucide-react";
import type { PublicSettings } from "../../shared/types";
import { api } from "../api";

interface QuickSetupWizardProps {
  settings: PublicSettings;
  onUpdated: () => Promise<void>;
  onFinishToOverview: () => void;
}

export function QuickSetupWizard({
  settings,
  onUpdated,
  onFinishToOverview,
}: QuickSetupWizardProps) {
  const [step, setStep] = useState<1 | 2 | 3>(
    settings.igAccessTokenConfigured ? 2 : 1
  );
  const [tokenInput, setTokenInput] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [ctaUrl, setCtaUrl] = useState("https://example.com/guide");
  const [simResult, setSimResult] = useState<string | null>(null);
  const [simRunning, setSimRunning] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleOAuthClick() {
    setError(null);
    try {
      const { url } = await api.startInstagramOAuth();
      window.location.href = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start OAuth");
    }
  }

  async function handleQuickConnect() {
    setError(null);
    setNotice(null);
    setConnecting(true);
    try {
      const res = await api.quickConnectInstagram({ accessToken: tokenInput });
      setNotice(
        `Connected @${res.account.username || res.account.name || res.account.id}!`
      );
      setTokenInput("");
      await onUpdated();
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify token");
    } finally {
      setConnecting(false);
    }
  }

  async function handleSaveLinkAndContinue() {
    setError(null);
    setFinishing(true);
    try {
      await api.completeOnboarding({ goLive: false, ctaUrl });
      await onUpdated();
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your link");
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
      await api.completeOnboarding({ goLive, ctaUrl });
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
      {/* Progress Steps Header */}
      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { num: 1, title: "1. Connect Instagram", sub: "1-click or paste token" },
          { num: 2, title: "2. Set Your Link", sub: "What DM sends automatically" },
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

      {/* STEP 1 */}
      {step === 1 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">
                Connect your Instagram Business or Creator account
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                No complicated IDs needed—we detect your @username and Account ID automatically.
              </p>
            </div>
            {settings.igAccessTokenConfigured && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected {settings.igUsername ? `@${settings.igUsername}` : ""}
              </span>
            )}
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            {settings.oauthAvailable && (
              <div className="flex flex-col justify-between rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-950/30 to-slate-950 p-5">
                <div>
                  <div className="text-sm font-semibold text-white">
                    Option A — 1-Click Instagram Login (Fastest)
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">
                    Sign in with Instagram and grant message/comment permissions in one step.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleOAuthClick()}
                  className="mt-5 inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg transition hover:brightness-110"
                >
                  <Instagram className="h-4 w-4" />
                  Connect with Instagram
                </button>
              </div>
            )}

            <div
              className={`rounded-2xl border border-slate-800 bg-slate-950/70 p-5 ${
                settings.oauthAvailable ? "" : "lg:col-span-2"
              }`}
            >
              <div className="text-sm font-semibold text-white">
                {settings.oauthAvailable
                  ? "Option B — Paste Access Token"
                  : "Paste Your Instagram Access Token"}
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Paste a single token from your Meta App Dashboard and click Connect. We handle
                everything else.
              </p>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  type="password"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste IGAA... or EAAG... token here"
                  className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
                />
                <button
                  type="button"
                  disabled={connecting || !tokenInput.trim()}
                  onClick={() => void handleQuickConnect()}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-fuchsia-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-fuchsia-500 disabled:opacity-50"
                >
                  {connecting ? "Connecting..." : "Connect Account"}
                </button>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
                <span>Want to try the dashboard first before connecting Instagram?</span>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1 font-semibold text-fuchsia-300 hover:underline"
                >
                  Skip &amp; test in Simulator <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center gap-2 text-fuchsia-300">
            <Link2 className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase tracking-wider">
              Ready-Made Starter Flow
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            Where should your automated DM send people?
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Whenever someone comments <code className="text-amber-300">guide</code>,{" "}
            <code className="text-amber-300">link</code>, or{" "}
            <code className="text-amber-300">send</code> on your Reel, InstaFlow replies to
            their comment and DMs them this button link.
          </p>

          <div className="mt-5 max-w-xl space-y-4">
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
                onClick={() => void handleSaveLinkAndContinue()}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60"
              >
                Save Link &amp; Continue <ArrowRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="rounded-xl border border-slate-700 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-slate-800"
              >
                Keep default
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
              Almost Done
            </span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-white">
            Run a 1-click test, then choose when to go live
          </h2>
          <p className="mt-1 text-xs text-slate-400">
            Test how InstaFlow responds to a comment right now without touching real followers.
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
