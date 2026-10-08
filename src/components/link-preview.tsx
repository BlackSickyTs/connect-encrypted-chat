import { useEffect, useState } from "react";
import { getLinkPreview, type LinkPreview } from "@/lib/link-preview.functions";

const URL_RE = /https?:\/\/[^\s<>"']+|(?<![@\w.])(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|app|cloud|gg|co|me|xyz|ai|tv|uk|de|in)(?:\/[^\s<>"']*)?/gi;

/** Links in a message (max 3), normalised to https. */
export function linksIn(text: string): string[] {
  const out = (text.match(URL_RE) ?? []).map((m) => { const c = m.replace(/[),.!?]+$/, ""); return /^https?:\/\//i.test(c) ? c : `https://${c}`; });
  return [...new Set(out)].slice(0, 3);
}

/** Message text with links made clickable. */
export function Linkified({ text }: { text: string }) {
  const parts: (string | { href: string; label: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const label = m[0].replace(/[),.!?]+$/, "");
    parts.push(text.slice(last, m.index), { href: /^https?:/i.test(label) ? label : `https://${label}`, label });
    last = m.index! + label.length;
  }
  parts.push(text.slice(last));
  return <>{parts.map((p, i) => typeof p === "string" ? p : <a key={i} href={p.href} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()} className="underline underline-offset-2">{p.label}</a>)}</>;
}

// In-memory only, so previews aren't re-fetched while you scroll.
const cache = new Map<string, Promise<LinkPreview | null>>();

export function LinkPreviewCard({ url }: { url: string }) {
  const [p, setP] = useState<LinkPreview | null>(null);
  useEffect(() => {
    let alive = true;
    if (!cache.has(url)) cache.set(url, getLinkPreview({ data: { url } }).catch(() => null));
    cache.get(url)!.then((r) => alive && setP(r));
    return () => { alive = false; };
  }, [url]);
  if (!p || (!p.title && !p.description && !p.image)) return null;
  return (
    <a href={p.url} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}
      className="mt-2 block max-w-sm overflow-hidden rounded-xl border-l-4 bg-background/60 text-foreground transition hover:bg-background/80"
      style={{ borderLeftColor: p.color ?? "hsl(var(--primary))" }}>
      <div className="space-y-1 p-3">
        {p.site && <div className="text-[11px] text-muted-foreground">{p.site}</div>}
        {p.title && <div className="line-clamp-2 text-sm font-semibold text-primary">{p.title}</div>}
        {p.description && <div className="line-clamp-3 text-xs text-muted-foreground">{p.description}</div>}
      </div>
      {p.image && <img src={p.image} alt="" loading="lazy" className="max-h-48 w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />}
    </a>
  );
}
