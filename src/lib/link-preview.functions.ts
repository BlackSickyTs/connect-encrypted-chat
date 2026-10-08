import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export type LinkPreview = { url: string; title: string | null; description: string | null; image: string | null; site: string | null; color: string | null };

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|.*\.local$|.*\.internal$)/i;

function decode(s: string) {
  return s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
}

function meta(html: string, keys: string[]): string | null {
  for (const k of keys) {
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, "i").exec(html);
    const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, "i").exec(html);
    const v = a?.[1] ?? b?.[1];
    if (v) return decode(v);
  }
  return null;
}

// Fetches only the public page someone linked, never stores it.
export const getLinkPreview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { url: string }) => {
    const u = new URL(d.url);
    if (!/^https?:$/.test(u.protocol) || PRIVATE_HOST.test(u.hostname)) throw new Error("Unsupported link");
    return { url: u.toString() };
  })
  .handler(async ({ data }): Promise<LinkPreview | null> => {
    try {
      const res = await fetch(data.url, {
        redirect: "follow",
        signal: AbortSignal.timeout(6000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; OnyxLinkPreview/1.0)", accept: "text/html" },
      });
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
      const html = (await res.text()).slice(0, 400_000);
      const base = res.url || data.url;
      const abs = (v: string | null) => { try { return v ? new URL(v, base).toString() : null; } catch { return null; } };
      const title = meta(html, ["og:title", "twitter:title"]) ?? (/<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1] ? decode(/<title[^>]*>([^<]*)<\/title>/i.exec(html)![1]!) : null);
      return {
        url: data.url,
        title,
        description: meta(html, ["og:description", "twitter:description", "description"]),
        image: abs(meta(html, ["og:image", "og:image:url", "twitter:image", "twitter:image:src"])),
        site: meta(html, ["og:site_name"]) ?? new URL(base).hostname.replace(/^www\./, ""),
        color: meta(html, ["theme-color"]),
      };
    } catch {
      return null;
    }
  });
