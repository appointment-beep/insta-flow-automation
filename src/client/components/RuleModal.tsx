import { useEffect, useState, type FormEvent } from "react";
import { X, Plus, Sparkles, MessageCircle, Send, Link2 } from "lucide-react";
import type {
  AutomationRule,
  CreateRuleInput,
  MatchMode,
  TriggerType,
} from "../../shared/types";
import { api } from "../api";

interface RuleModalProps {
  initialRule: AutomationRule | null;
  onClose: () => void;
  onSave: (input: CreateRuleInput, existingId?: string) => Promise<void>;
}

export function RuleModal({ initialRule, onClose, onSave }: RuleModalProps) {
  const [name, setName] = useState(initialRule?.name ?? "");
  const [description, setDescription] = useState(initialRule?.description ?? "");
  const [triggerType, setTriggerType] = useState<TriggerType>(
    initialRule?.triggerType ?? "comment"
  );
  const [targetMediaId, setTargetMediaId] = useState(
    initialRule?.targetMediaId ?? "*"
  );
  const [targetMediaLabel, setTargetMediaLabel] = useState(
    initialRule?.targetMediaLabel ?? "Any Post / Reel"
  );
  const [matchMode, setMatchMode] = useState<MatchMode>(
    initialRule?.matchMode ?? "contains"
  );
  const [keywordsText, setKeywordsText] = useState(
    initialRule?.keywords.join(", ") ?? "guide, link"
  );
  const [excludeText, setExcludeText] = useState(
    initialRule?.excludeKeywords.join(", ") ?? ""
  );
  const [publicReplyEnabled, setPublicReplyEnabled] = useState(
    initialRule?.publicReplyEnabled ?? true
  );
  const [publicRepliesText, setPublicRepliesText] = useState(
    initialRule?.publicReplies.join("\n") ??
      "Sent to your DMs! Check your requests ✨\nJust messaged you the link 🙌"
  );
  const [dmMessage, setDmMessage] = useState(
    initialRule?.dmMessage ??
      "Hey {{username}}! Thanks for reaching out about {{keyword}}. Here is what you asked for:"
  );
  const [dmCtaTitle, setDmCtaTitle] = useState(initialRule?.dmCtaTitle ?? "");
  const [dmCtaUrl, setDmCtaUrl] = useState(initialRule?.dmCtaUrl ?? "");
  const [cooldownMinutes, setCooldownMinutes] = useState(
    initialRule?.cooldownMinutes ?? 60
  );
  const [isActive, setIsActive] = useState(initialRule?.isActive ?? true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mediaOptions, setMediaOptions] = useState<
    Array<{ id: string; caption?: string; media_type?: string }>
  >([]);

  useEffect(() => {
    if (triggerType !== "comment") return;
    api
      .fetchMedia()
      .then((res) => {
        if (res.connected && res.media.length > 0) {
          setMediaOptions(res.media);
        }
      })
      .catch(() => {
        // Ignore if Instagram account isn't connected yet
      });
  }, [triggerType]);

  const previewText = dmMessage
    .replace(/\{\{\s*username\s*\}\}/gi, "alex_creator")
    .replace(/\{\{\s*keyword\s*\}\}/gi, keywordsText.split(",")[0]?.trim() || "guide")
    .replace(/\{\{\s*text\s*\}\}/gi, "Send me the guide please!");

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    const keywords = keywordsText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (!name.trim()) {
      setError("Please enter a rule name.");
      return;
    }
    if (matchMode !== "any" && keywords.length === 0) {
      setError("Add at least one trigger keyword, or switch Match Mode to 'Any Message'.");
      return;
    }
    if (!dmMessage.trim()) {
      setError("DM response message cannot be empty.");
      return;
    }

    setSaving(true);
    try {
      await onSave(
        {
          name: name.trim(),
          description: description.trim(),
          triggerType,
          targetMediaId: triggerType === "comment" ? targetMediaId.trim() || "*" : null,
          targetMediaLabel:
            triggerType === "comment"
              ? targetMediaLabel.trim() || "Any Post / Reel"
              : triggerType === "dm"
              ? "Direct Messages"
              : "Story Replies",
          matchMode,
          keywords,
          excludeKeywords: excludeText
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
          publicReplyEnabled: triggerType === "comment" ? publicReplyEnabled : false,
          publicReplies: publicRepliesText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          dmMessage: dmMessage.trim(),
          dmCtaTitle: dmCtaTitle.trim() || null,
          dmCtaUrl: dmCtaUrl.trim() || null,
          cooldownMinutes,
          isActive,
        },
        initialRule?.id
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save rule");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-tr from-fuchsia-500 to-amber-500 text-white">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                {initialRule ? "Edit Automation Rule" : "New Instagram Automation"}
              </h2>
              <p className="text-xs text-slate-400">
                Configure trigger keywords, public comment replies, and automated DMs.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid flex-1 gap-6 overflow-y-auto p-6 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            {error && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
                {error}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Rule Name
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Reel Comment 'GUIDE' -> Lead Magnet"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Trigger Source
                </label>
                <select
                  value={triggerType}
                  onChange={(e) => setTriggerType(e.target.value as TriggerType)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                >
                  <option value="comment">Post / Reel Comment</option>
                  <option value="dm">Incoming Direct Message</option>
                  <option value="story_reply">Story Reply</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Keyword Match Mode
                </label>
                <select
                  value={matchMode}
                  onChange={(e) => setMatchMode(e.target.value as MatchMode)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                >
                  <option value="contains">Contains Keyword</option>
                  <option value="exact">Exact Match</option>
                  <option value="regex">Regular Expression</option>
                  <option value="any">Any Message (Catch-all)</option>
                </select>
              </div>
            </div>

            {triggerType === "comment" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Which Post / Reel?
                  </label>
                  {mediaOptions.length > 0 ? (
                    <select
                      value={targetMediaId}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTargetMediaId(val);
                        if (val === "*") {
                          setTargetMediaLabel("Any Post / Reel");
                        } else {
                          const found = mediaOptions.find((m) => m.id === val);
                          setTargetMediaLabel(
                            found?.caption?.slice(0, 36) || `Post ${val.slice(-6)}`
                          );
                        }
                      }}
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                    >
                      <option value="*">Any Post or Reel (*)</option>
                      {mediaOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.media_type || "POST"}:{" "}
                          {m.caption ? m.caption.slice(0, 42) : m.id}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={targetMediaId}
                      onChange={(e) => setTargetMediaId(e.target.value)}
                      placeholder="* (Any Post / Reel)"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 font-mono text-xs text-white outline-none focus:border-fuchsia-500"
                    />
                  )}
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Post Label
                  </label>
                  <input
                    value={targetMediaLabel}
                    onChange={(e) => setTargetMediaLabel(e.target.value)}
                    placeholder="Any Post / Reel"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>
            )}

            {matchMode !== "any" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Trigger Keywords (comma-separated)
                  </label>
                  <input
                    value={keywordsText}
                    onChange={(e) => setKeywordsText(e.target.value)}
                    placeholder="guide, link, pdf"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-slate-300">
                    Exclude Keywords (optional)
                  </label>
                  <input
                    value={excludeText}
                    onChange={(e) => setExcludeText(e.target.value)}
                    placeholder="spam, stop"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
              </div>
            )}

            {triggerType === "comment" && (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">
                      Public Comment Reply
                    </div>
                    <div className="text-xs text-slate-400">
                      One variant is picked randomly per comment to avoid spam flags.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={publicReplyEnabled}
                    onChange={(e) => setPublicReplyEnabled(e.target.checked)}
                    className="h-4 w-4 accent-fuchsia-500"
                  />
                </div>
                {publicReplyEnabled && (
                  <textarea
                    rows={3}
                    value={publicRepliesText}
                    onChange={(e) => setPublicRepliesText(e.target.value)}
                    placeholder="One reply variant per line..."
                    className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 outline-none focus:border-fuchsia-500"
                  />
                )}
              </div>
            )}

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-300">
                  Automated DM Message
                </label>
                <div className="flex gap-1.5">
                  {["{{username}}", "{{keyword}}"].map((token) => (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setDmMessage((prev) => `${prev} ${token}`.trim())}
                      className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 font-mono text-[11px] text-fuchsia-300 hover:border-fuchsia-500/60"
                    >
                      + {token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={4}
                value={dmMessage}
                onChange={(e) => setDmMessage(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white outline-none focus:border-fuchsia-500"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  CTA Button Label
                </label>
                <input
                  value={dmCtaTitle}
                  onChange={(e) => setDmCtaTitle(e.target.value)}
                  placeholder="Open Link (max 20)"
                  maxLength={20}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  CTA Button URL
                </label>
                <input
                  value={dmCtaUrl}
                  onChange={(e) => setDmCtaUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Cooldown (minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  value={cooldownMinutes}
                  onChange={(e) => setCooldownMinutes(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Internal Description (optional)
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Notes about this campaign..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>

          {/* Live Instagram DM Preview Column */}
          <div className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-2">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Live IG Preview
                </span>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={isActive}
                    onChange={(e) => setIsActive(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  Rule Active
                </label>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-800/90 bg-slate-900/70 p-3.5">
                <div className="flex items-center gap-2 border-b border-slate-800 pb-2.5">
                  <div className="h-7 w-7 rounded-full bg-gradient-to-tr from-amber-400 via-fuchsia-500 to-violet-600 p-0.5">
                    <div className="h-full w-full rounded-full bg-slate-950" />
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">alex_creator</div>
                    <div className="text-[10px] text-slate-400">Instagram User</div>
                  </div>
                </div>

                {triggerType === "comment" && (
                  <div className="space-y-2 rounded-lg bg-slate-950/70 p-2.5 text-xs">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <MessageCircle className="h-3.5 w-3.5 text-amber-400" />
                      Public Comment Thread
                    </div>
                    <div className="text-slate-200">
                      <span className="font-semibold text-white">alex_creator</span> Send me the{" "}
                      {keywordsText.split(",")[0]?.trim() || "guide"}!
                    </div>
                    {publicReplyEnabled && publicRepliesText.trim() && (
                      <div className="ml-4 border-l-2 border-fuchsia-500/40 pl-2.5 text-fuchsia-200">
                        <span className="font-semibold text-white">your_brand</span>{" "}
                        {publicRepliesText.split("\n")[0]}
                      </div>
                    )}
                  </div>
                )}

                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
                    <Send className="h-3.5 w-3.5 text-fuchsia-400" />
                    Direct Message Bubble
                  </div>
                  <div className="rounded-2xl rounded-tl-sm bg-gradient-to-br from-fuchsia-600/90 to-violet-600/90 p-3 text-xs leading-relaxed text-white shadow">
                    {previewText || "Your automated DM preview appears here..."}
                    {dmCtaTitle.trim() && dmCtaUrl.trim() && (
                      <div className="mt-2.5 flex items-center justify-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 font-medium text-white">
                        <Link2 className="h-3.5 w-3.5" />
                        {dmCtaTitle.trim()}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-800 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-fuchsia-950/50 transition hover:brightness-110 disabled:opacity-60"
              >
                <Plus className="h-4 w-4" />
                {saving ? "Saving..." : initialRule ? "Update Rule" : "Create Rule"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
