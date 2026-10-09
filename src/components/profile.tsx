import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { toast } from "sonner";
import { Ban, BellOff, Bell, Download, MessageCircle, Pencil, Share, ImagePlus, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { BANNER_PRESETS, DECORATIONS, EFFECTS, NAMEPLATES, PROFILE_BUNDLES, findDecoration, findEffect, findNameplate } from "@/lib/cosmetics";
import mythicFrame from "@/assets/mythic-frame.jpg";
import { fileTooLarge } from "@/lib/limits";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type User = {
  id: string; username: string; display_name: string | null; avatar_url: string | null; about?: string | null; public_key?: string | null;
  banner_url?: string | null; banner_color?: string | null; accent_color?: string | null; pronouns?: string | null;
  profile_effect?: string | null; avatar_decoration?: string | null; nameplate?: string | null;
};
export const USER_COLUMNS = "id,username,display_name,avatar_url,about,public_key,banner_url,banner_color,accent_color,pronouns,profile_effect,avatar_decoration,nameplate";
export const uname = (u?: User) => u?.display_name || u?.username || "Unknown";

const vars = (colors: string[]) => ({ "--c1": colors[0], "--c2": colors[1] ?? colors[0], "--c3": colors[2] ?? colors[0] }) as CSSProperties;

export function Avatar({ name, url, size = 40 }: { name: string; url?: string | null | undefined; size?: number }) {
  return url ? (
    <img src={url} alt={name} loading="lazy" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}

export function DecoratedAvatar({ user, size = 40, decoration }: { user?: User | undefined; size?: number; decoration?: string | null }) {
  const d = findDecoration(decoration !== undefined ? decoration : user?.avatar_decoration);
  const av = <Avatar name={uname(user)} url={user?.avatar_url} size={size} />;
  if (!d) return av;
  return <span className={cn("deco shrink-0", `deco-${d.kind}`)} style={{ ...vars(d.colors), ["--r" as string]: `${size / 2}px` }}>{av}</span>;
}

export function Nameplate({ id, className, children }: { id?: string | null | undefined; className?: string; children: ReactNode }) {
  const p = findNameplate(id);
  return <div className={cn(p && `plate plate-${p.kind}`, className)} style={p ? vars(p.colors) : undefined}>{children}</div>;
}

export function EffectLayer({ id }: { id?: string | null | undefined }) {
  const fx = findEffect(id);
  const bits = useMemo(() => Array.from({ length: 16 }, (_, i) => ({ left: (i * 61) % 100, delay: (i * 0.37) % 4, dur: 3 + ((i * 7) % 4), size: 10 + ((i * 5) % 10) })), []);
  if (!fx) return null;
  if (["runes", "dragon", "veil"].includes(fx.kind)) return (
    <div aria-hidden="true" className={`fx fx-mythic fx-${fx.kind}`} style={vars(fx.colors)}>
      <img src={mythicFrame} alt="" loading="lazy" width={1024} height={1024} className="mythic-texture" />
      <div className="mythic-etching" />
      <div className="mythic-sigil"><span /><span /><span /></div>
      {bits.slice(0, 10).map((b, i) => <i key={i} className="mythic-mote" style={{ left: `${b.left}%`, animationDelay: `${b.delay}s`, animationDuration: `${b.dur + 3}s` }} />)}
    </div>
  );
  if (!fx.glyph) return <div className={`fx fx-${fx.kind}`} style={vars(fx.colors)} />;
  return (
    <div className={`fx fx-${fx.kind}`}>
      {bits.map((b, i) => (
        <span key={i} style={{ left: `${b.left}%`, top: fx.kind === "twinkle" ? `${(i * 37) % 90}%` : undefined, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, fontSize: b.size, color: fx.colors[i % fx.colors.length] }}>{fx.glyph}</span>
      ))}
    </div>
  );
}

function bannerStyle(u: User): CSSProperties {
  if (u.banner_url) return { backgroundImage: `url(${u.banner_url})`, backgroundSize: "cover", backgroundPosition: "center" };
  return { background: u.banner_color || u.accent_color || BANNER_PRESETS[0] };
}

/** The Discord-style card shown when you tap someone's avatar. */
export function ProfileView({ user, actions }: { user: User; actions?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-2xl border bg-card" style={user.accent_color ? { borderColor: user.accent_color, boxShadow: `0 0 0 1px ${user.accent_color}` } : undefined}>
      <EffectLayer id={user.profile_effect} />
      <div className="h-28" style={bannerStyle(user)} />
      <div className="relative z-[2] px-4 pb-4">
        <div className="-mt-10 mb-2 inline-flex rounded-full border-4 border-card bg-card">
          <DecoratedAvatar user={user} size={76} />
        </div>
        <Nameplate id={user.nameplate} className="rounded-xl px-2 py-1">
          <div className="font-display text-xl font-bold">{uname(user)}</div>
          <div className="text-sm text-muted-foreground">@{user.username}{user.pronouns ? ` · ${user.pronouns}` : ""}</div>
        </Nameplate>
        {user.about && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-muted p-3 text-sm">{user.about}</p>}
        {actions && <div className="relative z-10 mt-4 flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function ProfileCardDialog({ user, me, blocked, mutedUser, onClose, onMessage, onEdit, onChanged }: {
  user: User | null; me: string; blocked: boolean; mutedUser: boolean; onClose: () => void; onMessage: (id: string) => void; onEdit: () => void; onChanged: () => void;
}) {
  if (!user) return null;
  const self = user.id === me;
  async function toggleBlock() {
    const r = blocked ? await db.from("user_blocks").delete().eq("blocker_id", me).eq("blocked_id", user!.id) : await db.from("user_blocks").insert({ blocker_id: me, blocked_id: user!.id });
    if (r.error) { toast.error(r.error.message); return; }
    toast.success(blocked ? "Unblocked" : `${uname(user!)} is blocked`); onChanged();
  }
  async function toggleMute() {
    const r = mutedUser ? await db.from("user_mutes").delete().eq("user_id", me).eq("target_type", "user").eq("target_id", user!.id) : await db.from("user_mutes").insert({ user_id: me, target_type: "user", target_id: user!.id });
    if (r.error) { toast.error(r.error.message); return; }
    toast.success(mutedUser ? "Unmuted" : "Muted"); onChanged();
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm overflow-hidden border-0 bg-transparent p-0 shadow-none">
        <DialogHeader className="sr-only"><DialogTitle>{uname(user)}</DialogTitle></DialogHeader>
        <ProfileView user={user} actions={self ? (
          <Button className="flex-1 rounded-full" onClick={onEdit}><Pencil className="mr-1 h-4 w-4" /> Edit profile</Button>
        ) : (
          <>
            {!blocked && <Button className="flex-1 rounded-full" onClick={() => onMessage(user.id)}><MessageCircle className="mr-1 h-4 w-4" /> Message</Button>}
            <Button variant="secondary" className="rounded-full" onClick={toggleMute}>{mutedUser ? <Bell className="mr-1 h-4 w-4" /> : <BellOff className="mr-1 h-4 w-4" />}{mutedUser ? "Unmute" : "Mute"}</Button>
            <Button variant="secondary" className="rounded-full text-destructive" onClick={toggleBlock}><Ban className="mr-1 h-4 w-4" />{blocked ? "Unblock" : "Block"}</Button>
          </>
        )} />
      </DialogContent>
    </Dialog>
  );
}

async function uploadImage(me: string, f: File, prefix: string) {
  const err = fileTooLarge(f); if (err) { toast.error(err); return null; }
  const path = `${me}/${prefix}-${Date.now()}`;
  const up = await supabase.storage.from("media").upload(path, f); if (up.error) { toast.error(up.error.message); return null; }
  const { data } = await supabase.storage.from("media").createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
  return data?.signedUrl ?? null;
}

export function ProfileSettingsDialog({ open, me, users, blocks, mutes, onClose, onSaved, onChanged }: {
  open: boolean; me?: User | undefined; users: Record<string, User>; blocks: string[]; mutes: { target_type: string; target_id: string }[]; onClose: () => void; onSaved: () => void; onChanged: () => void;
}) {
  const [d, setD] = useState<User | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open && me) setD({ ...me }); }, [open, me]);
  if (!d) return null;
  const set = (patch: Partial<User>) => setD({ ...d, ...patch });
  async function save() {
    setBusy(true);
    const { id, username, public_key, ...rest } = d!; void username; void public_key;
    const r = await db.from("users").update({ ...rest, display_name: rest.display_name || null }).eq("id", id);
    setBusy(false);
    if (r.error) { toast.error(r.error.message); return; }
    toast.success("Profile saved"); onSaved();
  }
  const Pick = ({ active, onClick, children, label }: { active: boolean; onClick: () => void; children: ReactNode; label: string }) => (
    <Button type="button" variant="ghost" aria-label={label} aria-pressed={active} onClick={onClick} className={cn("relative h-auto min-w-0 flex-col gap-2 whitespace-normal rounded-lg border p-3 text-xs transition-all hover:bg-accent active:scale-95", active && "border-primary bg-accent")}>
      {children}<span className="truncate">{label}</span>
      {active && <Check className="absolute right-1.5 top-1.5 h-3.5 w-3.5" />}
    </Button>
  );
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-3xl overflow-y-auto">
        <DialogHeader><DialogTitle>Profile settings</DialogTitle></DialogHeader>
        <div className="grid gap-6 md:grid-cols-[1fr_300px]">
          <Tabs defaultValue="profile">
              <TabsList className="flex h-auto w-full flex-wrap">
              <TabsTrigger value="profile">Profile</TabsTrigger>
               <TabsTrigger value="bundles">Bundles</TabsTrigger>
              <TabsTrigger value="deco">Avatar</TabsTrigger>
              <TabsTrigger value="fx">Effects</TabsTrigger>
              <TabsTrigger value="plate">Nameplate</TabsTrigger>
              <TabsTrigger value="privacy">Blocked</TabsTrigger>
            </TabsList>
            <TabsContent value="profile" className="space-y-3">
              <Input placeholder="Display name" value={d.display_name ?? ""} onChange={(e) => set({ display_name: e.target.value })} maxLength={40} />
              <Input placeholder="Pronouns (e.g. he/him)" value={d.pronouns ?? ""} onChange={(e) => set({ pronouns: e.target.value })} maxLength={30} />
              <Textarea placeholder="About me" value={d.about ?? ""} onChange={(e) => set({ about: e.target.value })} maxLength={300} />
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-secondary px-3 py-2 text-sm hover:bg-accent">
                  <ImagePlus className="h-4 w-4" /> Profile photo
                  <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const u = await uploadImage(d.id, f, "avatar"); if (u) set({ avatar_url: u }); } }} />
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-secondary px-3 py-2 text-sm hover:bg-accent">
                  <ImagePlus className="h-4 w-4" /> Banner image
                  <input type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) { const u = await uploadImage(d.id, f, "banner"); if (u) set({ banner_url: u }); } }} />
                </label>
              </div>
              <div>
                <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Banner color</div>
                <div className="flex flex-wrap gap-2">
                  {BANNER_PRESETS.map((b) => <button key={b} onClick={() => set({ banner_color: b, banner_url: null })} className={cn("h-9 w-14 rounded-lg ring-offset-2 ring-offset-background transition active:scale-95", d.banner_color === b && !d.banner_url && "ring-2 ring-ring")} style={{ background: b }} />)}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Accent color</span>
                <input type="color" value={d.accent_color ?? "#3b82f6"} onChange={(e) => set({ accent_color: e.target.value })} className="h-9 w-14 cursor-pointer rounded-lg border bg-transparent" />
                {d.accent_color && <button className="text-xs text-muted-foreground underline" onClick={() => set({ accent_color: null })}>Clear</button>}
              </div>
            </TabsContent>
            <TabsContent value="bundles">
              <div className="grid grid-cols-2 gap-2">
                {PROFILE_BUNDLES.map((bundle) => <Pick key={bundle.effect} label={bundle.name} active={d.profile_effect === bundle.effect && d.avatar_decoration === bundle.decoration && d.nameplate === bundle.nameplate} onClick={() => set({ profile_effect: bundle.effect, avatar_decoration: bundle.decoration, nameplate: bundle.nameplate })}>
                  <div className="relative flex h-32 w-full items-center justify-center overflow-hidden rounded-lg bg-muted">
                    <EffectLayer id={bundle.effect} />
                    <div className="relative z-[2] flex flex-col items-center gap-4"><DecoratedAvatar user={d} decoration={bundle.decoration} size={38} /><Nameplate id={bundle.nameplate} className="max-w-full truncate px-2 py-1">{uname(d)}</Nameplate></div>
                  </div>
                </Pick>)}
              </div>
            </TabsContent>
            <TabsContent value="deco">
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                <Pick active={!d.avatar_decoration} onClick={() => set({ avatar_decoration: null })} label="None"><DecoratedAvatar user={d} decoration={null} size={44} /></Pick>
                {DECORATIONS.map((x) => <Pick key={x.id} active={d.avatar_decoration === x.id} onClick={() => set({ avatar_decoration: x.id })} label={x.name}><DecoratedAvatar user={d} decoration={x.id} size={44} /></Pick>)}
              </div>
            </TabsContent>
            <TabsContent value="fx">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                <Pick active={!d.profile_effect} onClick={() => set({ profile_effect: null })} label="None"><div className="h-16 w-full rounded-lg bg-muted" /></Pick>
                {EFFECTS.map((x) => <Pick key={x.id} active={d.profile_effect === x.id} onClick={() => set({ profile_effect: x.id })} label={x.name}><div className="relative h-16 w-full overflow-hidden rounded-lg bg-muted"><EffectLayer id={x.id} /></div></Pick>)}
              </div>
            </TabsContent>
            <TabsContent value="plate">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Pick active={!d.nameplate} onClick={() => set({ nameplate: null })} label="None"><div className="w-full rounded-lg bg-muted px-3 py-2 text-left text-sm font-medium">{uname(d)}</div></Pick>
                {NAMEPLATES.map((x) => <Pick key={x.id} active={d.nameplate === x.id} onClick={() => set({ nameplate: x.id })} label={x.name}><Nameplate id={x.id} className="w-full rounded-lg px-3 py-2 text-left text-sm font-medium">{uname(d)}</Nameplate></Pick>)}
              </div>
            </TabsContent>
            <TabsContent value="privacy" className="space-y-2">
              {blocks.length === 0 && mutes.filter((m) => m.target_type === "user").length === 0 && <p className="text-sm text-muted-foreground">You haven't blocked or muted anyone.</p>}
              {blocks.map((id) => (
                <div key={id} className="flex items-center gap-3 rounded-xl bg-muted p-2">
                  <Avatar name={uname(users[id])} url={users[id]?.avatar_url} size={32} /><span className="flex-1 text-sm">{uname(users[id])} <span className="text-muted-foreground">· blocked</span></span>
                  <Button size="sm" variant="secondary" onClick={async () => { await db.from("user_blocks").delete().eq("blocker_id", d.id).eq("blocked_id", id); onChanged(); }}>Unblock</Button>
                </div>
              ))}
              {mutes.filter((m) => m.target_type === "user").map((m) => (
                <div key={m.target_id} className="flex items-center gap-3 rounded-xl bg-muted p-2">
                  <Avatar name={uname(users[m.target_id])} url={users[m.target_id]?.avatar_url} size={32} /><span className="flex-1 text-sm">{uname(users[m.target_id])} <span className="text-muted-foreground">· muted</span></span>
                  <Button size="sm" variant="secondary" onClick={async () => { await db.from("user_mutes").delete().eq("user_id", d.id).eq("target_type", "user").eq("target_id", m.target_id); onChanged(); }}>Unmute</Button>
                </div>
              ))}
            </TabsContent>
          </Tabs>
          <div className="space-y-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Preview</div>
            <ProfileView user={d} />
            <InstallAppButton />
            <Button disabled={busy} className="w-full rounded-full" onClick={save}>{busy ? "Saving…" : "Save changes"}</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type BIPEvent = Event & { prompt: () => Promise<void> };
/** Install-to-home-screen button for Android/desktop, with instructions on iPhone. */
export function InstallAppButton({ compact }: { compact?: boolean }) {
  const [evt, setEvt] = useState<BIPEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [installed, setInstalled] = useState(true);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    setIos(/iphone|ipad|ipod/i.test(navigator.userAgent));
    const h = (e: Event) => { e.preventDefault(); setEvt(e as BIPEvent); };
    window.addEventListener("beforeinstallprompt", h);
    return () => window.removeEventListener("beforeinstallprompt", h);
  }, []);
  if (installed || (!evt && !ios)) return null;
  const click = async () => {
    if (evt) { await evt.prompt(); setEvt(null); return; }
    toast("Install Onyx on iPhone", { description: "Tap the Share button in Safari, then “Add to Home Screen”.", icon: <Share className="h-4 w-4" />, duration: 8000 });
  };
  return compact
    ? <Button size="icon" variant="ghost" onClick={click} title="Install app"><Download className="h-4 w-4" /></Button>
    : <Button variant="secondary" className="w-full rounded-full" onClick={click}><Download className="mr-1 h-4 w-4" /> Install the app</Button>;
}
