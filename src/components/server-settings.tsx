import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Shield, Check, X, Minus, Hash, Megaphone, FolderPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { P, PERM_LIST, has } from "@/lib/permissions";
import { Avatar, uname, type User } from "@/components/profile";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type Role = { id: string; server_id: string; name: string; color: string | null; position: number; permissions: number; is_default: boolean };
export type Category = { id: string; server_id: string; name: string; position: number };
export type Override = { id: string; channel_id: string | null; category_id: string | null; role_id: string; allow: number; deny: number };
export type ChannelRow = { id: string; server_id: string; name: string; type: string; position: number; category_id: string | null; topic: string | null };

const ROLE_COLORS = ["#34d399", "#22d3ee", "#a78bfa", "#f472b6", "#fbbf24", "#f87171", "#60a5fa", "#e2e8f0"];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div className="space-y-2"><div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">{title}</div>{children}</div>;
}

/* ------------------------------ Server settings ------------------------------ */
export function ServerSettingsDialog({ open, serverId, serverName, myPerms, isOwner, users, onClose, onChanged }: {
  open: boolean; serverId: string; serverName: string; myPerms: number; isOwner: boolean; users: Record<string, User>; onClose: () => void; onChanged: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "roles" | "members">("overview");
  const [name, setName] = useState(serverName);
  const [roles, setRoles] = useState<Role[]>([]);
  const [members, setMembers] = useState<{ user_id: string; role: string }[]>([]);
  const [memberRoles, setMemberRoles] = useState<{ user_id: string; role_id: string }[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const canRoles = has(myPerms, P.MANAGE_ROLES);

  async function load() {
    const [r, m, mr] = await Promise.all([
      db.from("server_roles").select("*").eq("server_id", serverId).order("position", { ascending: false }),
      db.from("server_members").select("user_id,role").eq("server_id", serverId),
      db.from("member_roles").select("user_id,role_id").eq("server_id", serverId),
    ]);
    setRoles(r.data ?? []); setMembers(m.data ?? []); setMemberRoles(mr.data ?? []);
  }
  useEffect(() => { if (open) { setName(serverName); load(); } }, [open, serverId]);

  const role = roles.find((r) => r.id === sel) ?? null;
  async function saveRole(patch: Partial<Role>) {
    if (!role) return;
    setRoles((rs) => rs.map((r) => (r.id === role.id ? { ...r, ...patch } : r)));
    const res = await db.from("server_roles").update(patch).eq("id", role.id);
    if (res.error) { toast.error(res.error.message); load(); } else onChanged();
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-panel max-w-3xl gap-0 overflow-hidden p-0">
        <div className="flex h-[min(640px,85dvh)] flex-col md:flex-row">
          <div className="flex shrink-0 gap-1 border-b p-3 md:w-48 md:flex-col md:border-b-0 md:border-r">
            <DialogHeader className="hidden px-2 pb-3 md:block"><DialogTitle className="truncate text-sm">{serverName}</DialogTitle></DialogHeader>
            {(["overview", "roles", "members"] as const).map((t) => (
              <button key={t} onClick={() => setTab(t)} className={cn("rounded-lg px-3 py-2 text-left text-sm capitalize text-muted-foreground transition hover:bg-accent hover:text-foreground", tab === t && "bg-accent text-foreground")}>{t}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            {tab === "overview" && (
              <div className="space-y-6">
                <Section title="Server name">
                  <div className="flex gap-2">
                    <Input value={name} disabled={!has(myPerms, P.MANAGE_SERVER) && !isOwner} onChange={(e) => setName(e.target.value)} />
                    <Button disabled={!name.trim() || name === serverName} onClick={async () => {
                      const r = await db.from("servers").update({ name: name.trim() }).eq("id", serverId);
                      if (r.error) toast.error(r.error.message); else { toast.success("Saved"); onChanged(); }
                    }}>Save</Button>
                  </div>
                  {!isOwner && <p className="text-xs text-muted-foreground">Only the owner can rename the server.</p>}
                </Section>
              </div>
            )}

            {tab === "roles" && (
              <div className="grid gap-5 md:grid-cols-[180px_1fr]">
                <div className="space-y-1">
                  {canRoles && <Button size="sm" variant="secondary" className="mb-2 w-full" onClick={async () => {
                    const r = await db.from("server_roles").insert({ server_id: serverId, name: "new role", color: ROLE_COLORS[roles.length % ROLE_COLORS.length], position: roles.length, permissions: P.VIEW | P.SEND | P.ATTACH | P.LINKS }).select().single();
                    if (r.error) { toast.error(r.error.message); return; }
                    await load(); setSel(r.data.id);
                  }}><Plus className="mr-1 h-4 w-4" /> Create role</Button>}
                  {roles.map((r) => (
                    <button key={r.id} onClick={() => setSel(r.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent", sel === r.id && "bg-accent")}>
                      <span className="h-3 w-3 rounded-full" style={{ background: r.color ?? "var(--muted-foreground)" }} />
                      <span className="truncate">{r.name}</span>
                    </button>
                  ))}
                </div>
                {role ? (
                  <div className="space-y-5">
                    <Section title="Role name">
                      <Input defaultValue={role.name} key={role.id} disabled={!canRoles || role.is_default} onBlur={(e) => e.target.value.trim() && e.target.value !== role.name && saveRole({ name: e.target.value.trim() })} />
                    </Section>
                    {!role.is_default && <Section title="Color">
                      <div className="flex flex-wrap gap-2">{ROLE_COLORS.map((c) => (
                        <button key={c} disabled={!canRoles} onClick={() => saveRole({ color: c })} className={cn("h-7 w-7 rounded-full ring-offset-2 ring-offset-background transition", role.color === c && "ring-2 ring-ring")} style={{ background: c }} />
                      ))}</div>
                    </Section>}
                    <Section title="Permissions">
                      <div className="divide-y rounded-xl border">
                        {PERM_LIST.map((p) => (
                          <label key={p.bit} className="flex items-center gap-3 px-3 py-2.5">
                            <div className="min-w-0 flex-1"><div className="text-sm font-medium">{p.label}</div><div className="text-xs text-muted-foreground">{p.hint}</div></div>
                            <Switch checked={(role.permissions & p.bit) !== 0} disabled={!canRoles}
                              onCheckedChange={(on) => saveRole({ permissions: on ? role.permissions | p.bit : role.permissions & ~p.bit })} />
                          </label>
                        ))}
                      </div>
                    </Section>
                    {!role.is_default && canRoles && <Button variant="ghost" className="text-destructive" onClick={async () => {
                      if (!confirm(`Delete role "${role.name}"?`)) return;
                      const r = await db.from("server_roles").delete().eq("id", role.id);
                      if (r.error) toast.error(r.error.message); else { setSel(null); load(); onChanged(); }
                    }}><Trash2 className="mr-1 h-4 w-4" /> Delete role</Button>}
                  </div>
                ) : <p className="text-sm text-muted-foreground">Pick a role to edit what it can do. Everyone has <b>@everyone</b>.</p>}
              </div>
            )}

            {tab === "members" && (
              <div className="space-y-2">
                {members.map((m) => {
                  const u = users[m.user_id]; const mine = memberRoles.filter((x) => x.user_id === m.user_id).map((x) => x.role_id);
                  return (
                    <div key={m.user_id} className="rounded-xl border p-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={u ? uname(u) : "?"} url={u?.avatar_url} size={36} />
                        <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{u ? uname(u) : "Unknown"}</div><div className="text-xs text-muted-foreground">{m.role === "owner" ? "Owner" : "@" + (u?.username ?? "")}</div></div>
                        {m.role !== "owner" && has(myPerms, P.KICK) && <Button size="sm" variant="ghost" className="text-destructive" onClick={async () => {
                          if (!confirm("Remove this person from the server?")) return;
                          const r = await db.from("server_members").delete().eq("server_id", serverId).eq("user_id", m.user_id);
                          if (r.error) toast.error(r.error.message); else load();
                        }}>Kick</Button>}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {roles.filter((r) => !r.is_default).map((r) => {
                          const on = mine.includes(r.id);
                          return (
                            <button key={r.id} disabled={!canRoles} onClick={async () => {
                              const res = on ? await db.from("member_roles").delete().eq("user_id", m.user_id).eq("role_id", r.id)
                                : await db.from("member_roles").insert({ server_id: serverId, user_id: m.user_id, role_id: r.id });
                              if (res.error) toast.error(res.error.message); else { load(); onChanged(); }
                            }} className={cn("flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs transition", on ? "border-transparent bg-accent text-foreground" : "text-muted-foreground opacity-60 hover:opacity-100")}>
                              <span className="h-2 w-2 rounded-full" style={{ background: r.color ?? "currentColor" }} />{r.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Channel / category editor ------------------------------ */
type Tri = "allow" | "deny" | "inherit";
function triOf(o: Override | undefined, bit: number): Tri { return o ? (o.allow & bit ? "allow" : o.deny & bit ? "deny" : "inherit") : "inherit"; }

export function ChannelEditorDialog({ open, serverId, channel, category, categories, onClose, onChanged }: {
  open: boolean; serverId: string; channel?: ChannelRow | null; category?: Category | null; categories: Category[]; onClose: () => void; onChanged: () => void;
}) {
  const isCat = !!category; const target = channel ?? category;
  const [name, setName] = useState(""); const [topic, setTopic] = useState(""); const [catId, setCatId] = useState<string | null>(null);
  const [roles, setRoles] = useState<Role[]>([]); const [ovs, setOvs] = useState<Override[]>([]); const [roleId, setRoleId] = useState<string | null>(null);

  async function load() {
    if (!target) return;
    const [r, o] = await Promise.all([
      db.from("server_roles").select("*").eq("server_id", serverId).order("position", { ascending: false }),
      db.from("channel_overrides").select("*").eq(isCat ? "category_id" : "channel_id", target.id),
    ]);
    setRoles(r.data ?? []); setOvs(o.data ?? []);
    setRoleId((cur) => cur ?? (r.data ?? []).find((x: Role) => x.is_default)?.id ?? null);
  }
  useEffect(() => {
    if (!open || !target) return;
    setName(target.name); setTopic(channel?.topic ?? ""); setCatId(channel?.category_id ?? null); setRoleId(null); load();
  }, [open, target?.id]);

  async function setTri(bit: number, v: Tri) {
    if (!target || !roleId) return;
    const cur = ovs.find((o) => o.role_id === roleId);
    let allow = (cur?.allow ?? 0) & ~bit, deny = (cur?.deny ?? 0) & ~bit;
    if (v === "allow") allow |= bit; if (v === "deny") deny |= bit;
    const row = { server_id: serverId, role_id: roleId, channel_id: isCat ? null : target.id, category_id: isCat ? target.id : null, allow, deny };
    const res = cur ? await db.from("channel_overrides").update({ allow, deny }).eq("id", cur.id) : await db.from("channel_overrides").insert(row);
    if (res.error) toast.error(res.error.message); else { load(); onChanged(); }
  }

  if (!target) return null;
  const ov = ovs.find((o) => o.role_id === roleId);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-panel max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2">{isCat ? <FolderPlus className="h-4 w-4" /> : channel?.type === "announcement" ? <Megaphone className="h-4 w-4" /> : <Hash className="h-4 w-4" />}{isCat ? "Category settings" : "Channel settings"}</DialogTitle></DialogHeader>
        <div className="space-y-5">
          <Section title="Name"><Input value={name} onChange={(e) => setName(isCat ? e.target.value : e.target.value.toLowerCase().replace(/\s+/g, "-"))} /></Section>
          {!isCat && <>
            <Section title="Topic"><Input value={topic} placeholder="What's this channel about?" onChange={(e) => setTopic(e.target.value)} /></Section>
            <Section title="Category">
              <div className="flex flex-wrap gap-1.5">
                {[{ id: null as string | null, name: "No category" }, ...categories].map((c) => (
                  <button key={c.id ?? "none"} onClick={() => setCatId(c.id)} className={cn("rounded-full border px-3 py-1 text-xs", catId === c.id ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground")}>{c.name}</button>
                ))}
              </div>
            </Section>
          </>}
          <div className="flex gap-2">
            <Button disabled={!name.trim()} onClick={async () => {
              const patch = isCat ? { name: name.trim() } : { name: name.trim(), topic: topic.trim() || null, category_id: catId };
              const r = await db.from(isCat ? "channel_categories" : "channels").update(patch).eq("id", target.id);
              if (r.error) toast.error(r.error.message); else { toast.success("Saved"); onChanged(); }
            }}>Save changes</Button>
            <Button variant="ghost" className="text-destructive" onClick={async () => {
              if (!confirm(isCat ? "Delete this category? Its channels will stay, without a category." : "Delete this channel and all its messages?")) return;
              const r = await db.from(isCat ? "channel_categories" : "channels").delete().eq("id", target.id);
              if (r.error) toast.error(r.error.message); else { onChanged(); onClose(); }
            }}><Trash2 className="mr-1 h-4 w-4" /> Delete</Button>
          </div>

          <Section title={isCat ? "Permissions (apply to every channel inside)" : "Permissions"}>
            <div className="flex flex-wrap gap-1.5">
              {roles.map((r) => (
                <button key={r.id} onClick={() => setRoleId(r.id)} className={cn("flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", roleId === r.id ? "border-primary bg-primary/15 text-foreground" : "text-muted-foreground")}>
                  <Shield className="h-3 w-3" style={{ color: r.color ?? undefined }} />{r.name}{ovs.some((o) => o.role_id === r.id && (o.allow || o.deny)) && <span className="h-1.5 w-1.5 rounded-full bg-primary" />}
                </button>
              ))}
            </div>
            <div className="divide-y rounded-xl border">
              {PERM_LIST.filter((p) => p.channel).map((p) => {
                const v = triOf(ov, p.bit);
                return (
                  <div key={p.bit} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1"><div className="text-sm font-medium">{p.label}</div><div className="text-xs text-muted-foreground">{p.hint}</div></div>
                    <div className="flex overflow-hidden rounded-lg border">
                      {([["deny", X, "bg-destructive/80 text-destructive-foreground"], ["inherit", Minus, "bg-accent text-foreground"], ["allow", Check, "bg-primary text-primary-foreground"]] as const).map(([k, Icon, on]) => (
                        <button key={k} title={k === "inherit" ? "Use role default" : k} onClick={() => setTri(p.bit, k)} className={cn("px-2.5 py-1.5 text-muted-foreground transition", v === k && on)}><Icon className="h-3.5 w-3.5" /></button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground">Red blocks it, green allows it, middle uses the role's normal setting. Tip: deny "View channel" for @everyone and allow it for one role to make a private channel.</p>
          </Section>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------ Create channel / category ------------------------------ */
export function CreateChannelDialog({ open, serverId, categories, defaultCategory, mode, onClose, onDone }: {
  open: boolean; serverId: string; categories: Category[]; defaultCategory: string | null; mode: "channel" | "category"; onClose: () => void; onDone: () => void;
}) {
  const [name, setName] = useState(""); const [type, setType] = useState("text"); const [cat, setCat] = useState<string | null>(defaultCategory); const [priv, setPriv] = useState(false);
  useEffect(() => { if (open) { setName(""); setType("text"); setCat(defaultCategory); setPriv(false); } }, [open, defaultCategory]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="glass-panel">
        <DialogHeader><DialogTitle>{mode === "category" ? "New category" : "New channel"}</DialogTitle></DialogHeader>
        {mode === "channel" && (
          <div className="grid grid-cols-2 gap-2">
            {([["text", Hash, "Text", "Chat, images, links"], ["announcement", Megaphone, "Announcement", "Only managers post"]] as const).map(([t, Icon, l, d]) => (
              <button key={t} onClick={() => setType(t)} className={cn("rounded-xl border p-3 text-left transition", type === t ? "border-primary bg-primary/10" : "hover:bg-accent")}>
                <Icon className="mb-1 h-4 w-4" /><div className="text-sm font-medium">{l}</div><div className="text-xs text-muted-foreground">{d}</div>
              </button>
            ))}
          </div>
        )}
        <Input autoFocus placeholder={mode === "category" ? "Category name" : "new-channel"} value={name}
          onChange={(e) => setName(mode === "category" ? e.target.value : e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
        {mode === "channel" && categories.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {[{ id: null as string | null, name: "No category" }, ...categories].map((c) => (
              <button key={c.id ?? "none"} onClick={() => setCat(c.id)} className={cn("rounded-full border px-3 py-1 text-xs", cat === c.id ? "border-primary bg-primary/15" : "text-muted-foreground")}>{c.name}</button>
            ))}
          </div>
        )}
        <label className="flex items-center justify-between rounded-xl border px-3 py-2.5 text-sm">
          <div><div className="font-medium">Private</div><div className="text-xs text-muted-foreground">Hide from @everyone — give access with roles later</div></div>
          <Switch checked={priv} onCheckedChange={setPriv} />
        </label>
        <Button disabled={!name.trim()} onClick={async () => {
          const table = mode === "category" ? "channel_categories" : "channels";
          const row = mode === "category" ? { server_id: serverId, name: name.trim(), position: categories.length } : { server_id: serverId, name: name.trim(), type, position: 999, category_id: cat };
          const r = await db.from(table).insert(row).select().single();
          if (r.error) { toast.error(r.error.message); return; }
          if (priv) {
            const ev = await db.from("server_roles").select("id").eq("server_id", serverId).eq("is_default", true).single();
            if (ev.data) await db.from("channel_overrides").insert({ server_id: serverId, role_id: ev.data.id, deny: P.VIEW, allow: 0, channel_id: mode === "channel" ? r.data.id : null, category_id: mode === "category" ? r.data.id : null });
          }
          onDone();
        }}>Create</Button>
      </DialogContent>
    </Dialog>
  );
}
