import { useState, type FormEvent } from "react";
import { Play, Sparkles, CheckCircle2, AlertTriangle, Clock } from "lucide-react";
import type { AutomationLog, AutomationRule, TriggerType } from "../../shared/types";
import { api } from "../api";

interface SimulatorPanelProps {
  rules?: AutomationRule[];
  onSimulated: () => void;
}

const PRESETS: Array<{
  label: string;
  eventType: TriggerType;
  username: string;
  text: string;
}> = [
  {
    label: 'Comment "guide"',
    eventType: "comment",
    username: "maya_design",
    text: "Can you send me the guide please?",
  },
  {
    label: 'DM "pricing"',
    eventType: "dm",
    username: "founder_raj",
    text: "Hey! What is your pricing for monthly packages?",
  },
  {
    label: 'Comment "collab"',
    eventType: "comment",
    username: "studio_leo",
    text: "collab",
  },
  {
    label: "Unmatched comment",
    eventType: "comment",
    username: "casual_fan",
    text: "Love this reel!! 🔥",
  },
];

export function SimulatorPanel({ rules = [], onSimulated }: SimulatorPanelProps) {
  const [eventType, setEventType] = useState<TriggerType>("comment");
  const [username, setUsername] = useState("maya_design");
  const [text, setText] = useState("Can you send me the guide please?");
  const [mediaId, setMediaId] = useState("17999999999999999");
  const [bypassCooldown, setBypassCooldown] = useState(true);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AutomationLog | null>(null);
  const [error, setError] = useState<string | null>(null);

  const specificMediaRules = rules.filter(
    (r) => r.triggerType === "comment" && r.targetMediaId && r.targetMediaId !== "*"
  );

  async function handleRun(e?: FormEvent) {
    e?.preventDefault();
    setError(null);
    setRunning(true);
    try {
      const { log } = await api.simulate({
        eventType,
        username,
        text,
        mediaId,
        bypassCooldown,
      });
      setResult(log);
      onSimulated();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Simulation failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={handleRun}
        className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-5"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">
              Live Webhook Simulator
            </h3>
            <p className="text-xs text-slate-400">
              Test rule matching, templates, and D1 logging without sending real Instagram DMs.
            </p>
          </div>
          <Sparkles className="h-5 w-5 text-fuchsia-400" />
        </div>

        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => {
                setEventType(p.eventType);
                setUsername(p.username);
                setText(p.text);
              }}
              className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-300 transition hover:border-fuchsia-500/60 hover:text-white"
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Event Type
            </label>
            <select
              value={eventType}
              onChange={(e) => setEventType(e.target.value as TriggerType)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
            >
              <option value="comment">Post / Reel Comment</option>
              <option value="dm">Direct Message</option>
              <option value="story_reply">Story Reply</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Instagram Username
            </label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="maya_design"
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
            />
          </div>
        </div>

        {eventType === "comment" && (
          <div>
            <div className="mb-1 flex items-center justify-between">
              <label className="text-xs font-medium text-slate-300">
                Target Post / Reel Media ID
              </label>
              {specificMediaRules.length > 0 && (
                <select
                  value={mediaId}
                  onChange={(e) => setMediaId(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-fuchsia-300"
                >
                  <option value="17999999999999999">Any / Generic Post</option>
                  {specificMediaRules.map((r) => (
                    <option key={r.id} value={r.targetMediaId!}>
                      {r.targetMediaLabel} ({r.targetMediaId})
                    </option>
                  ))}
                </select>
              )}
            </div>
            <input
              value={mediaId}
              onChange={(e) => setMediaId(e.target.value)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-xs text-white outline-none focus:border-fuchsia-500"
            />
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-300">
            Incoming Comment / DM Text
          </label>
          <textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
          />
        </div>

        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={bypassCooldown}
              onChange={(e) => setBypassCooldown(e.target.checked)}
              className="h-4 w-4 accent-fuchsia-500"
            />
            Reset cooldown before running
          </label>

          <button
            type="submit"
            disabled={running}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow transition hover:brightness-110 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {running ? "Running..." : "Fire Webhook"}
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
      </form>

      <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <h3 className="text-base font-semibold text-white">Execution Trace</h3>
        <p className="mb-4 text-xs text-slate-400">
          Inspect exactly how your Worker evaluated the simulated Instagram event.
        </p>

        {!result ? (
          <div className="flex h-60 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 text-center text-xs text-slate-500">
            Click &ldquo;Fire Webhook&rdquo; to simulate an incoming comment or DM.
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950 px-4 py-3">
              <div className="flex items-center gap-2">
                {result.status === "simulated" ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                ) : result.status === "cooldown" ? (
                  <Clock className="h-4 w-4 text-amber-400" />
                ) : (
                  <AlertTriangle className="h-4 w-4 text-slate-400" />
                )}
                <span className="font-medium capitalize text-white">{result.status}</span>
              </div>
              <span className="font-mono text-xs text-slate-400">{result.id}</span>
            </div>

            <div className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Matched Rule</span>
                <span className="font-medium text-white">
                  {result.ruleName ?? "None (No active match)"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Matched Keyword</span>
                <span className="font-mono text-fuchsia-300">
                  {result.matchedKeyword ?? "—"}
                </span>
              </div>
            </div>

            {result.publicReplyText && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3.5 text-xs">
                <div className="mb-1 font-semibold text-amber-300">
                  Public Comment Reply
                </div>
                <p className="text-slate-200">{result.publicReplyText}</p>
              </div>
            )}

            {result.dmSentText && (
              <div className="rounded-xl border border-fuchsia-500/20 bg-fuchsia-500/5 p-3.5 text-xs">
                <div className="mb-1 font-semibold text-fuchsia-300">
                  Private DM Dispatched
                </div>
                <p className="whitespace-pre-wrap text-slate-200">{result.dmSentText}</p>
              </div>
            )}

            {result.errorMessage && (
              <div className="rounded-xl border border-slate-700 bg-slate-950 p-3 text-xs text-slate-400">
                {result.errorMessage}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
