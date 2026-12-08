import { useEffect, useState } from "react";
import { Film, Globe, Image as ImageIcon, Layers, CheckCircle2 } from "lucide-react";
import type { InstagramMediaItem } from "../../shared/types";
import { api } from "../api";

interface MediaPickerProps {
  targetMediaId: string;
  targetMediaLabel: string;
  onChange: (mediaId: string, mediaLabel: string) => void;
}

export function MediaPicker({
  targetMediaId,
  targetMediaLabel,
  onChange,
}: MediaPickerProps) {
  const [scope, setScope] = useState<"all" | "specific">(
    targetMediaId && targetMediaId !== "*" ? "specific" : "all"
  );
  const [media, setMedia] = useState<InstagramMediaItem[]>([]);
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"all" | "REELS" | "POST">("all");

  useEffect(() => {
    setLoading(true);
    api
      .fetchMedia()
      .then((res) => {
        setConnected(res.connected);
        setMedia(res.media ?? []);
      })
      .catch(() => {
        setConnected(false);
      })
      .finally(() => setLoading(false));
  }, []);

  function selectAllPosts() {
    setScope("all");
    onChange("*", "Any Post / Reel");
  }

  function selectSpecificMode() {
    setScope("specific");
    if (targetMediaId === "*") {
      onChange("", "Specific Reel / Post");
    }
  }

  const filteredMedia = media.filter((m) => {
    if (filter === "all") return true;
    const isReel = m.media_product_type === "REELS" || m.media_type === "VIDEO";
    return filter === "REELS" ? isReel : !isReel;
  });

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
      <div className="text-xs font-medium text-slate-300">
        Where should this automation run?
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={selectAllPosts}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
            scope === "all"
              ? "border-fuchsia-500/60 bg-fuchsia-500/15 text-white"
              : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
          }`}
        >
          <Globe className="h-4 w-4 shrink-0 text-fuchsia-400" />
          <div>
            <div className="font-semibold">All Reels &amp; Posts</div>
            <div className="text-[10px] text-slate-400">Triggers on every post</div>
          </div>
        </button>

        <button
          type="button"
          onClick={selectSpecificMode}
          className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs transition ${
            scope === "specific"
              ? "border-fuchsia-500/60 bg-fuchsia-500/15 text-white"
              : "border-slate-800 bg-slate-900/60 text-slate-400 hover:text-slate-200"
          }`}
        >
          <Film className="h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <div className="font-semibold">Specific Reel or Post</div>
            <div className="text-[10px] text-slate-400">Pick one exact video/post</div>
          </div>
        </button>
      </div>

      {scope === "specific" && (
        <div className="space-y-3 pt-1">
          {connected && media.length > 0 && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-slate-400">
                  Pick from your recent Reels &amp; Posts:
                </span>
                <div className="flex gap-1">
                  {(["all", "REELS", "POST"] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => setFilter(kind)}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium ${
                        filter === kind
                          ? "bg-slate-800 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {kind === "all" ? "All" : kind === "REELS" ? "Reels" : "Posts"}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid max-h-52 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                {filteredMedia.map((item) => {
                  const selected = targetMediaId === item.id;
                  const isReel =
                    item.media_product_type === "REELS" || item.media_type === "VIDEO";
                  const thumb = item.thumbnail_url || item.media_url;
                  const label =
                    item.caption?.trim().slice(0, 38) ||
                    `${isReel ? "Reel" : "Post"} ${item.id.slice(-6)}`;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onChange(item.id, label)}
                      className={`flex items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                        selected
                          ? "border-fuchsia-500 bg-fuchsia-500/15"
                          : "border-slate-800 bg-slate-900/70 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-950">
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={label}
                            className="h-full w-full object-cover"
                          />
                        ) : isReel ? (
                          <Film className="h-4 w-4 text-amber-400" />
                        ) : item.media_type === "CAROUSEL_ALBUM" ? (
                          <Layers className="h-4 w-4 text-sky-400" />
                        ) : (
                          <ImageIcon className="h-4 w-4 text-fuchsia-400" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              isReel
                                ? "bg-amber-500/20 text-amber-300"
                                : "bg-sky-500/20 text-sky-300"
                            }`}
                          >
                            {isReel ? "Reel" : "Post"}
                          </span>
                          {selected && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          )}
                        </div>
                        <div className="mt-1 truncate text-[11px] font-medium text-slate-200">
                          {label}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {loading && (
            <div className="text-[11px] text-slate-400">
              Loading your Instagram Reels &amp; Posts...
            </div>
          )}

          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                {connected && media.length > 0
                  ? "Selected Reel / Post ID"
                  : "Reel / Post Media ID (connect Instagram to pick visually)"}
              </label>
              <input
                value={targetMediaId === "*" ? "" : targetMediaId}
                onChange={(e) => {
                  const raw = e.target.value;
                  const urlMatch = raw.match(
                    /instagram\.com\/(?:reel|reels|p|tv)\/([A-Za-z0-9_-]+)/i
                  );
                  if (urlMatch && media.length > 0) {
                    const matched = media.find((m) =>
                      m.permalink?.includes(`/${urlMatch[1]}`)
                    );
                    if (matched) {
                      onChange(
                        matched.id,
                        matched.caption?.trim().slice(0, 38) || `Reel ${urlMatch[1]}`
                      );
                      return;
                    }
                  }
                  onChange(
                    raw,
                    targetMediaLabel === "Any Post / Reel"
                      ? "Specific Reel / Post"
                      : targetMediaLabel
                  );
                }}
                placeholder="Paste Reel/Post URL or select above"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 font-mono text-xs text-white outline-none focus:border-fuchsia-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-400">
                Friendly Reel / Post Name
              </label>
              <input
                value={targetMediaLabel}
                onChange={(e) => onChange(targetMediaId, e.target.value)}
                placeholder="e.g. Launch Reel"
                className="w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none focus:border-fuchsia-500"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
