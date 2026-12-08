import { useState, type FormEvent } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Instagram,
  Lock,
  MessageCircle,
  Send,
  Sparkles,
} from "lucide-react";
import type { AuthUser } from "../../shared/types";
import { api } from "../api";

interface AuthScreenProps {
  onAuthenticated: (user: AuthUser) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res =
        mode === "register"
          ? await api.register({ name, businessName, email, password })
          : await api.login({ email, password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 lg:grid lg:grid-cols-2">
      {/* Left Brand / Value Panel */}
      <div className="relative flex flex-col justify-between overflow-hidden border-b border-slate-800/80 bg-gradient-to-br from-slate-900 via-slate-950 to-fuchsia-950/30 p-8 lg:border-b-0 lg:border-r lg:p-14">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-tr from-amber-500 via-fuchsia-500 to-violet-600 text-white shadow-lg shadow-fuchsia-950/50">
            <Instagram className="h-6 w-6" />
          </div>
          <div>
            <div className="text-lg font-bold tracking-tight text-white">InstaFlow</div>
            <div className="text-xs text-slate-400">
              Instagram DM &amp; Comment Automation
            </div>
          </div>
        </div>

        <div className="my-10 max-w-lg space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-1 text-xs font-medium text-fuchsia-300">
            <Sparkles className="h-3.5 w-3.5" /> 3-Minute Guided Setup · Zero Coding
          </div>

          <h1 className="text-3xl font-bold leading-tight tracking-tight text-white sm:text-4xl">
            Turn every Instagram comment &amp; DM into instant leads.
          </h1>

          <p className="text-sm leading-relaxed text-slate-400 sm:text-base">
            Log in to your private workspace to auto-reply to Reel comments, deliver lead
            magnets in DMs, and track every customer conversation in real time.
          </p>

          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
              <MessageCircle className="mb-2 h-5 w-5 text-amber-400" />
              <div className="text-sm font-semibold text-white">Comment-to-DM</div>
              <div className="mt-1 text-xs text-slate-400">
                Reply publicly and send a DM with your link automatically.
              </div>
            </div>
            <div className="rounded-2xl border border-slate-800/90 bg-slate-900/60 p-4">
              <Send className="mb-2 h-5 w-5 text-fuchsia-400" />
              <div className="text-sm font-semibold text-white">1-Click Templates</div>
              <div className="mt-1 text-xs text-slate-400">
                Pre-built pricing, guide, and collab flows ready out of the box.
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" /> Isolated customer accounts
          </span>
          <span className="flex items-center gap-1.5">
            <Lock className="h-4 w-4 text-emerald-400" /> Safe Dry-Run testing included
          </span>
        </div>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6 rounded-3xl border border-slate-800 bg-slate-900/70 p-7 shadow-2xl">
          <div className="grid grid-cols-2 rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "login"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded-lg py-2 text-xs font-semibold transition ${
                mode === "register"
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Create Account
            </button>
          </div>

          <div>
            <h2 className="text-xl font-bold text-white">
              {mode === "login" ? "Welcome back" : "Create your customer account"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === "login"
                ? "Sign in to manage your Instagram automations and leads."
                : "Get your own private automation dashboard with 3 starter flows."}
            </p>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Your Name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Sharma"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-300">
                    Brand / Instagram Handle (optional)
                  </label>
                  <input
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    placeholder="@mybrand"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-fuchsia-950/50 transition hover:brightness-110 disabled:opacity-60"
            >
              {loading
                ? "Please wait..."
                : mode === "login"
                ? "Sign In to Dashboard"
                : "Create Workspace"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
