import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Hash, Megaphone, MessageCircle, Plus, Send, Users, LogOut, ImagePlus, Search, Copy, Trash2, Pencil, Reply, X, ArrowLeft, CheckCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { Server as ServerIcon, User as UserIcon, ChevronRight, Lock, ShieldCheck } from "lucide-react";
import { loadIdentity, unlockWithPassword, forgetIdentity, encryptMessage, decryptMessage, shareKey, encryptFile, decryptFileUrl, type Identity, type Payload } from "@/lib/e2e";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "Chats — Onyx" },
      { name: "description", content: "Your chats, groups and servers on Onyx." },
      { property: "og:title", content: "Chats — Onyx" },
      { property: "og:description", content: "Your chats, groups and servers on Onyx." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChatApp,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

type User = { id: string; username: string; display_name: string | null; avatar_url: string | null; about?: string | null; public_key?: string | null };
type Conv = { id: string; type: string; name: string | null; members: User[]; myStatus: string };
type Server = { id: string; name: string; owner_id: string; invite_code: string | null };
type Channel = { id: string; server_id: string; name: string; type: string; position: number };
type Msg = {
  id: string; conversation_id: string | null; channel_id: string | null; sender_id: string; content: string | null;
  type: string; media_url: string | null; created_at: string; reply_to_id: string | null; edited_at: string | null;
  encrypted?: boolean; keys?: Record<string, string> | null;
};
type Target = { kind: "conv"; id: string } | { kind: "channel"; id: string } | null;
type Receipt = { message_id: string; user_id: string; read_at: string };

function Avatar({ name, url, size = 40 }: { name: string; url?: string | null | undefined; size?: number }) {
  return url ? (
    <img src={url} alt={name} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <div className="flex shrink-0 items-center justify-center rounded-full bg-accent font-semibold text-accent-foreground" style={{ width: size, height: size, fontSize: size * 0.4 }}>
      {name.slice(0, 1).toUpperCase()}
    </div>
  );
}
const uname = (u?: User) => u?.display_name || u?.username || "Unknown";

function ChatApp() {
  const { user } = Route.useRouteContext();
  const me = user.id;
  const nav = useNavigate();
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [needUnlock, setNeedUnlock] = useState(false);
  const [find, setFind] = useState("");
  useEffect(() => { loadIdentity(me).then((id) => (id ? setIdentity(id) : setNeedUnlock(true))); }, [me]);
  const [view, setView] = useState<"chats" | string>("chats"); // "chats" or server id
  const [convs, setConvs] = useState<Conv[]>([]);
  const [servers, setServers] = useState<Server[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channelServers, setChannelServers] = useState<Record<string, string>>({});
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<Record<string, User>>({});
  const [target, setTarget] = useState<Target>(null);
  const [tab, setTab] = useState<"chats" | "servers">("chats");
  const [dialog, setDialog] = useState<null | "dm" | "group" | "server" | "channel" | "profile">(null);

  async function loadUsers() {
    const { data } = await db.from("users").select("id,username,display_name,avatar_url,about,public_key");
    const map: Record<string, User> = {};
    (data ?? []).forEach((u: User) => (map[u.id] = u));
    setUsers(map);
  }
  async function loadConvs() {
    const { data, error } = await db.rpc("my_conversations");
    if (error) { toast.error(error.message); return; }
    setConvs((data ?? []).map((c: any) => ({ id: c.id, type: c.type, name: c.name, members: (c.member_ids ?? []).map((id: string) => ({ id })), myStatus: "accepted" })));
  }
  async function loadServers() {
    const { data } = await db.from("servers").select("*").order("created_at");
    setServers(data ?? []);
    const { data: channelRows } = await db.from("channels").select("id,server_id");
    setChannelServers(Object.fromEntries((channelRows ?? []).map((channel: Pick<Channel, "id" | "server_id">) => [channel.id, channel.server_id])));
  }
  async function loadUnread() {
    const { data } = await db.rpc("my_unread_counts");
    setUnread(Object.fromEntries((data ?? []).map((row: { target_type: string; target_id: string; unread_count: number }) => [`${row.target_type}:${row.target_id}`, Number(row.unread_count)])));
  }
  async function loadChannels(sid: string) {
    const { data } = await db.from("channels").select("*").eq("server_id", sid).order("position");
    setChannels(data ?? []);
    return data as Channel[];
  }
  useEffect(() => {
    db.rpc("ensure_my_profile").then(() => loadUsers());
    loadConvs(); loadServers(); loadUnread();
    let t2: ReturnType<typeof setTimeout> | undefined;
    const ch = supabase.channel("me-" + me)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, () => { clearTimeout(t2); t2 = setTimeout(() => { loadConvs(); loadUnread(); }, 800); })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_receipts" }, () => loadUnread())
      .on("postgres_changes", { event: "*", schema: "public", table: "conversation_participants", filter: `user_id=eq.${me}` }, () => { loadConvs(); loadUsers(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "server_members", filter: `user_id=eq.${me}` }, () => loadServers())
      .subscribe();
    const onFocus = () => { loadConvs(); loadServers(); loadUnread(); };
    window.addEventListener("focus", onFocus);
    const t = setInterval(onFocus, 20000);
    return () => { supabase.removeChannel(ch); window.removeEventListener("focus", onFocus); clearInterval(t); };
  }, []);
  const accepted = convs.filter((c) => c.myStatus !== "pending");
  const requests = convs.filter((c) => c.myStatus === "pending");
  const [showReq, setShowReq] = useState(false);
  const listed = showReq ? requests : accepted;
  useEffect(() => {
    if (view !== "chats") loadChannels(view).then((ch) => ch?.[0] && setTarget({ kind: "channel", id: ch.find((c) => c.type === "text")?.id ?? ch[0].id }));
    else setTarget(null);
  }, [view]);

  const convTitle = (c: Conv) => {
    if (c.type === "group") return c.name || "Group";
    const other = c.members.find((m) => m.id !== me);
    return uname(users[other?.id ?? ""]);
  };
  const server = servers.find((s) => s.id === view);
  const activeConv = target?.kind === "conv" ? convs.find((c) => c.id === target.id) : undefined;
  const activeChannel = target?.kind === "channel" ? channels.find((c) => c.id === target.id) : undefined;
  const isOwner = server?.owner_id === me;
  const q = find.trim().toLowerCase();
  const shownConvs = q ? listed.filter((c) => convTitle(c).toLowerCase().includes(q)) : listed;
  const people = q ? Object.values(users).filter((u) => u.id !== me && (u.username + " " + (u.display_name ?? "")).toLowerCase().includes(q) && !shownConvs.some((c) => c.type === "direct" && c.members.some((m) => m.id === u.id))) : [];
  const serverUnread = (serverId: string) => Object.entries(unread).reduce((total, [key, count]) => {
    const channelId = key.startsWith("channel:") ? key.slice(8) : "";
    return total + (channelServers[channelId] === serverId ? count : 0);
  }, 0);
  async function openDm(uid: string) {
    const r = await db.rpc("start_direct", { _other: uid });
    if (r.error) { toast.error(r.error.message); return; }
    setFind(""); await loadConvs(); setView("chats"); setTab("chats"); setTarget({ kind: "conv", id: r.data });
  }

  if (!identity) {
    return needUnlock ? <UnlockScreen me={me} email={user.email ?? ""} onDone={setIdentity} onSignOut={async () => { await supabase.auth.signOut(); nav({ to: "/auth" }); }} />
      : <div className="flex h-[100dvh] items-center justify-center bg-background text-muted-foreground"><Lock className="mr-2 h-4 w-4" /> Unlocking your messages…</div>;
  }

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-background">
      {/* Rail */}
      <nav className="hidden w-[72px] shrink-0 flex-col items-center gap-2 bg-rail py-3 md:flex">
        <RailBtn active={view === "chats"} onClick={() => setView("chats")} label="Chats"><MessageCircle className="h-5 w-5" /></RailBtn>
        <div className="my-1 h-px w-8 bg-border" />
        {servers.map((s) => (
          <RailBtn key={s.id} active={view === s.id} onClick={() => setView(s.id)} label={s.name} badge={serverUnread(s.id)}>
            <span className="font-display text-sm font-bold">{s.name.slice(0, 2).toUpperCase()}</span>
          </RailBtn>
        ))}
        <RailBtn onClick={() => setDialog("server")} label="Add server"><Plus className="h-5 w-5" /></RailBtn>
        <div className="mt-auto flex flex-col items-center gap-2">
          <button onClick={() => setDialog("profile")} title="Profile"><Avatar name={uname(users[me])} url={users[me]?.avatar_url} size={40} /></button>
          <RailBtn onClick={async () => { forgetIdentity(me); await supabase.auth.signOut(); nav({ to: "/auth" }); }} label="Sign out"><LogOut className="h-4 w-4" /></RailBtn>
        </div>
      </nav>

      {/* List panel */}
      <aside className={cn("w-full shrink-0 flex-col border-r bg-panel pt-[env(safe-area-inset-top)] md:flex md:w-72", target ? "hidden" : "flex")}>
        {tab === "servers" && view === "chats" ? (
          <div className="flex flex-1 flex-col md:hidden">
            <div className="flex items-center justify-between px-5 pb-2 pt-5">
              <h1 className="text-3xl font-bold">Servers</h1>
              <Button size="icon" variant="secondary" className="rounded-full" onClick={() => setDialog("server")}><Plus className="h-5 w-5" /></Button>
            </div>
            <div className="flex-1 overflow-y-auto px-3 pb-24">
              {servers.length === 0 && <p className="p-4 text-sm text-muted-foreground">You're not in any servers. Create one or join with a code.</p>}
              {servers.map((sv) => (
                <button key={sv.id} onClick={() => setView(sv.id)} className="flex w-full items-center gap-3 rounded-2xl p-3 text-left active:bg-accent">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-secondary font-display font-bold">{sv.name.slice(0, 2).toUpperCase()}</div>
                  <span className="min-w-0 flex-1 truncate font-medium">{sv.name}</span>
                  <UnreadBadge count={serverUnread(sv.id)} />
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                </button>
              ))}
            </div>
          </div>
        ) : view === "chats" ? (
          <>
            <div className="flex items-center justify-between px-5 pb-2 pt-5 md:p-4">
              <h2 className="text-3xl font-bold md:text-lg">Chats</h2>
              <div className="flex gap-1">
                <Button size="icon" variant="ghost" onClick={() => setDialog("dm")} title="New chat"><MessageCircle className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" onClick={() => setDialog("group")} title="New group"><Users className="h-4 w-4" /></Button>
              </div>
            </div>
            <div className="px-3 pb-2 md:px-3">
              <div className="relative">
                <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
                <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search chats or find people to DM" className="h-10 rounded-full bg-muted pl-9" />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-2 pb-24 md:pb-2">
              {requests.length > 0 && (
                <button onClick={() => setShowReq(!showReq)} className="mb-1 flex w-full items-center justify-between rounded-2xl bg-secondary px-4 py-3 text-sm font-medium">
                  {showReq ? "← Back to chats" : "Message requests"}
                  {!showReq && <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">{requests.length}</span>}
                </button>
              )}
              {shownConvs.length === 0 && people.length === 0 && <p className="p-4 text-sm text-muted-foreground">{q ? "Nobody found with that name." : "No chats yet. Search for someone above to send them a message."}</p>}
              {shownConvs.map((c) => {
                const other = users[c.members.find((m) => m.id !== me)?.id ?? ""];
                return (
                  <button key={c.id} onClick={() => setTarget({ kind: "conv", id: c.id })}
                    className={cn("flex w-full items-center gap-3 rounded-2xl p-3 text-left transition-colors hover:bg-accent active:bg-accent md:p-2.5", target?.id === c.id && "bg-accent")}>
                    {c.type === "group" ? <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-secondary"><Users className="h-4 w-4" /></div> : <Avatar name={convTitle(c)} url={other?.avatar_url} size={48} />}
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{convTitle(c)}</div>
                      <div className="truncate text-xs text-muted-foreground">{c.type === "group" ? `${c.members.length} members` : "@" + (other?.username ?? "")}</div>
                    </div>
                    <UnreadBadge count={unread[`conv:${c.id}`] ?? 0} />
                  </button>
                );
              })}
              {people.length > 0 && (
                <>
                  <div className="px-3 pb-1 pt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">People</div>
                  {people.map((u) => (
                    <button key={u.id} onClick={() => openDm(u.id)} className="flex w-full items-center gap-3 rounded-2xl p-3 text-left hover:bg-accent md:p-2.5">
                      <Avatar name={uname(u)} url={u.avatar_url} size={48} />
                      <div className="min-w-0 flex-1"><div className="truncate font-medium">{uname(u)}</div><div className="truncate text-xs text-muted-foreground">@{u.username}</div></div>
                      <span className="rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">Message</span>
                    </button>
                  ))}
                </>
              )}
            </div>
          </>
        ) : server ? (
          <>
            <div className="border-b p-4">
              <div className="flex min-w-0 items-center gap-2">
                <Button size="icon" variant="ghost" className="-ml-2 shrink-0 md:hidden" onClick={() => { setView("chats"); setTab("servers"); }}><ArrowLeft className="h-5 w-5" /></Button>
                <h2 className="truncate text-2xl font-bold md:text-lg">{server.name}</h2>
              </div>
              <button className="mt-1 flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => { navigator.clipboard.writeText(server.invite_code ?? ""); toast.success("Invite code copied"); }}>
                <Copy className="h-3 w-3" /> Invite: {server.invite_code}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2">
              <div className="flex items-center justify-between px-2 py-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Channels
                {isOwner && <button onClick={() => setDialog("channel")}><Plus className="h-4 w-4" /></button>}
              </div>
              {channels.map((ch) => (
                <button key={ch.id} onClick={() => setTarget({ kind: "channel", id: ch.id })}
                  className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-3 text-base md:rounded-lg md:px-2 md:py-1.5 md:text-sm text-muted-foreground hover:bg-accent hover:text-foreground", target?.id === ch.id && "bg-accent text-foreground")}>
                   {ch.type === "announcement" ? <Megaphone className="h-4 w-4" /> : <Hash className="h-4 w-4" />} <span className="min-w-0 flex-1 truncate">{ch.name}</span>
                   <UnreadBadge count={unread[`channel:${ch.id}`] ?? 0} />
                </button>
              ))}
              <div className="mt-4 px-2">
                <Button variant="ghost" size="sm" className="w-full justify-start text-destructive" onClick={async () => {
                  if (!confirm(isOwner ? "Delete this server?" : "Leave this server?")) return;
                  const r = isOwner ? await db.from("servers").delete().eq("id", server.id) : await db.from("server_members").delete().eq("server_id", server.id).eq("user_id", me);
                  if (r.error) { toast.error(r.error.message); return; }
                  setView("chats"); loadServers();
                }}>{isOwner ? "Delete server" : "Leave server"}</Button>
              </div>
            </div>
          </>
        ) : null}
        {!target && view === "chats" && (
          <div className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t bg-rail/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
            {([["chats", "Chats", MessageCircle], ["servers", "Servers", ServerIcon], ["me", "Profile", UserIcon]] as const).map(([k, label, Icon]) => (
              <button key={k} onClick={() => (k === "me" ? setDialog("profile") : setTab(k))}
                className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-muted-foreground", tab === k && "text-foreground")}>
                <Icon className="h-6 w-6" />{label}
              </button>
            ))}
          </div>
        )}
      </aside>

      {/* Chat */}
      <main className={cn("min-w-0 flex-1 flex-col", target ? "flex" : "hidden md:flex")}>
        {target ? (
          <ChatPane key={target.id} target={target} me={me} users={users} identity={identity}
            memberIds={activeConv?.members.map((m) => m.id) ?? []} onOpenDm={(uid) => openDm(uid)}
            title={activeConv ? convTitle(activeConv) : activeChannel?.name ?? ""}
            icon={activeChannel ? (activeChannel.type === "announcement" ? <Megaphone className="h-4 w-4" /> : <Hash className="h-4 w-4" />) : null}
            readOnly={activeChannel?.type === "announcement" && !isOwner}
            pending={activeConv?.myStatus === "pending"}
             onRead={loadUnread}
            onRespond={async (ok) => {
              const q = db.from("conversation_participants");
              const r = ok ? await q.update({ status: "accepted" }).eq("conversation_id", target.id).eq("user_id", me)
                : await q.delete().eq("conversation_id", target.id).eq("user_id", me);
              if (r.error) { toast.error(r.error.message); return; }
              if (!ok) setTarget(null);
              setShowReq(false); loadConvs();
            }}
            onBack={() => setTarget(null)} />
        ) : (
          <div className="bg-grain flex flex-1 flex-col items-center justify-center text-center text-muted-foreground">
            <MessageCircle className="mb-4 h-10 w-10" />
            <p>Pick a chat or channel to start talking.</p>
          </div>
        )}
      </main>

      <UserPickerDialog open={dialog === "dm" || dialog === "group"} group={dialog === "group"} users={Object.values(users).filter((u) => u.id !== me)}
        onClose={() => setDialog(null)}
        onDone={async (ids, name) => {
          if (dialog !== "group") { setDialog(null); if (ids[0]) await openDm(ids[0]); return; }
          const r = await db.rpc("create_group", { _name: name, _members: ids });
          if (r.error) { toast.error(r.error.message); return; }
          setDialog(null); await loadConvs(); setView("chats"); setTarget({ kind: "conv", id: r.data });
        }} />
      <ServerDialog open={dialog === "server"} onClose={() => setDialog(null)} onDone={async (sid) => { setDialog(null); await loadServers(); setView(sid); }} />
      <ChannelDialog open={dialog === "channel"} serverId={view} onClose={() => setDialog(null)} onDone={() => { setDialog(null); loadChannels(view); }} />
      <ProfileDialog open={dialog === "profile"} me={users[me]} onClose={() => setDialog(null)} onDone={() => { setDialog(null); loadUsers(); }} />
    </div>
  );
}

function RailBtn({ children, active, onClick, label, badge = 0 }: { children: React.ReactNode; active?: boolean; onClick: () => void; label: string; badge?: number }) {
  return (
    <button title={label} onClick={onClick}
      className={cn("relative flex h-12 w-12 items-center justify-center rounded-3xl bg-secondary text-secondary-foreground transition-all hover:rounded-2xl hover:bg-primary hover:text-primary-foreground",
        active && "rounded-2xl bg-primary text-primary-foreground")}>
      {children}
      {badge > 0 && <span className="absolute -right-1 -top-1 flex min-h-5 min-w-5 items-center justify-center rounded-full border-2 border-rail bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">{badge > 99 ? "99+" : badge}</span>}
    </button>
  );
}

function UnreadBadge({ count }: { count: number }) {
  if (count < 1) return null;
  return <span className="flex min-h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground">{count > 99 ? "99+" : count}</span>;
}

function ChatPane({ target, me, users, identity, memberIds, onOpenDm, title, icon, readOnly, pending, onRespond, onBack, onRead }: {
  target: NonNullable<Target>; me: string; identity: Identity; memberIds: string[]; onOpenDm: (uid: string) => void; users: Record<string, User>; title: string; icon: React.ReactNode; readOnly: boolean; pending: boolean; onRespond: (ok: boolean) => void; onBack: () => void; onRead: () => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Msg | null>(null);
  const [editing, setEditing] = useState<Msg | null>(null);
  const [q, setQ] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const col = target.kind === "conv" ? "conversation_id" : "channel_id";
  const [plain, setPlain] = useState<Record<string, Payload | null>>({});
  const [senderKeys, setSenderKeys] = useState<Record<string, string | null>>({});
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [expectedReaderIds, setExpectedReaderIds] = useState<string[]>(memberIds.filter((id) => id !== me));

  // Decrypt any encrypted messages we haven't decrypted yet, then pass the
  // message key on to chat members who set up encryption after it was sent.
  const ck = (m: Msg) => m.id + (m.edited_at ?? "") + "#" + Object.keys(m.keys ?? {}).length;
  useEffect(() => {
    let alive = true;
    const todo = msgs.filter((m) => m.encrypted && !(ck(m) in plain));
    if (!todo.length) return;
    (async () => {
      const pubs: Record<string, string | null> = { ...senderKeys };
      const getPub = async (uid: string) => {
        if (users[uid]?.public_key) return users[uid].public_key;
        if (!(uid in pubs)) { const { data } = await db.from("users").select("public_key").eq("id", uid).maybeSingle(); pubs[uid] = data?.public_key ?? null; }
        return pubs[uid];
      };
      let rec: { id: string; public_key: string | null }[] | null = null;
      const out: Record<string, Payload | null> = {};
      for (const m of todo) {
        try {
          const { payload, raw } = await decryptMessage(identity, me, m.sender_id, getPub, m.content ?? "", m.keys ?? null);
          out[ck(m)] = payload;
          rec ??= await recipients();
          const missing = rec.filter((r) => r.public_key && !(m.keys ?? {})[r.id]);
          if (missing.length) {
            const add = await shareKey(identity, me, m.sender_id, raw, missing);
            db.rpc("add_message_keys", { _mid: m.id, _keys: add });
          }
        } catch { out[ck(m)] = null; }
      }
      if (alive) { setSenderKeys(pubs); setPlain((p) => ({ ...p, ...out })); }
    })();
    return () => { alive = false; };
  }, [msgs, users]);
  const payloadOf = (m: Msg): Payload | null | undefined => (m.encrypted ? plain[ck(m)] : (m.content ? { t: m.content } : {}));
  const textOf = (m: Msg) => { const p = payloadOf(m); return p === undefined ? "…" : p === null ? null : p.t ?? ""; };

  async function recipients(): Promise<{ id: string; public_key: string | null }[]> {
    let ids = memberIds;
    if (target.kind === "channel") { const r = await db.rpc("channel_member_ids", { _chid: target.id }); ids = r.data ?? []; }
    if (!ids.length) return [];
    const { data } = await db.from("users").select("id,public_key").in("id", ids);
    const rows = data ?? [];
    setExpectedReaderIds(rows.map((row: { id: string }) => row.id).filter((id: string) => id !== me));
    return rows;
  }

  async function loadReceipts(messageIds: string[]) {
    if (!messageIds.length) { setReceipts([]); return; }
    const { data } = await db.from("message_receipts").select("message_id,user_id,read_at").in("message_id", messageIds);
    setReceipts(data ?? []);
  }

  async function markVisibleMessagesRead() {
    if (document.visibilityState !== "visible") return;
    const result = await db.rpc("mark_chat_read", { _kind: target.kind, _target_id: target.id });
    if (!result.error) onRead();
  }

  useEffect(() => {
    db.from("messages").select("*").eq(col, target.id).order("created_at").limit(500).then(({ data }: any) => {
      const rows = data ?? [];
      setMsgs(rows);
      loadReceipts(rows.map((message: Msg) => message.id));
      markVisibleMessagesRead();
    });
    recipients();
    const ch = supabase.channel("m-" + target.id)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `${col}=eq.${target.id}` }, (p: any) => {
        setMsgs((cur) => {
          if (p.eventType === "INSERT") return cur.some((m) => m.id === p.new.id) ? cur : [...cur, p.new];
          if (p.eventType === "UPDATE") return cur.map((m) => (m.id === p.new.id ? p.new : m));
          if (p.eventType === "DELETE") return cur.filter((m) => m.id !== p.old.id);
          return cur;
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "message_receipts" }, (payload: any) => {
        setReceipts((current) => {
          if (payload.eventType === "DELETE") return current.filter((receipt) => !(receipt.message_id === payload.old.message_id && receipt.user_id === payload.old.user_id));
          const next = payload.new as Receipt;
          return [...current.filter((receipt) => !(receipt.message_id === next.message_id && receipt.user_id === next.user_id)), next];
        });
      })
      .subscribe();
    const onVisible = () => markVisibleMessagesRead();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => { supabase.removeChannel(ch); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible); };
  }, [target.id]);
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs.length]);
  useEffect(() => {
    if (!msgs.length) return;
    loadReceipts(msgs.map((message) => message.id));
    if (msgs.some((message) => message.sender_id !== me)) markVisibleMessagesRead();
  }, [msgs.length]);

  async function send(extra?: { type: string; m: NonNullable<Payload["m"]> }) {
    const content = text.trim();
    if (!content && !extra) return;
    const rec = await recipients();
    if (editing) {
      const old = payloadOf(editing) ?? {};
      const e = await encryptMessage(identity, me, { ...old, t: content }, rec);
      const r = await db.from("messages").update({ content: e.content, keys: e.keys, encrypted: true, edited_at: new Date().toISOString() }).eq("id", editing.id);
      if (r.error) { toast.error(r.error.message); return; }
      setEditing(null); setText(""); return;
    }
    const payload: Payload = { ...(content ? { t: content } : {}), ...(extra ? { m: extra.m } : {}) };
    const e = await encryptMessage(identity, me, payload, rec);
    const r = await db.from("messages").insert({ [col]: target.id, sender_id: me, content: e.content, keys: e.keys, encrypted: true, type: extra?.type ?? "text", reply_to_id: reply?.id ?? null }).select().single();
    if (r.error) { toast.error(r.error.message); return; }
    setMsgs((cur) => (cur.some((m) => m.id === r.data.id) ? cur : [...cur, r.data]));
    setText(""); setReply(null);
  }
  async function upload(f: File) {
    const path = `${me}/${Date.now()}-${f.name.replace(/[^\w.-]/g, "_")}`;
    const { blob, key } = await encryptFile(f);
    const up = await supabase.storage.from("media").upload(path + ".enc", blob, { contentType: "application/octet-stream" });
    if (up.error) { toast.error(up.error.message); return; }
    const { data } = await supabase.storage.from("media").createSignedUrl(path + ".enc", 60 * 60 * 24 * 365 * 5);
    if (!data?.signedUrl) { toast.error("Upload failed"); return; }
    send({ type: f.type.startsWith("video") ? "video" : f.type.startsWith("image") ? "image" : "file", m: { url: data.signedUrl, key, mime: f.type || "application/octet-stream", name: f.name } });
  }

  const shown = useMemo(() => (q ? msgs.filter((m) => textOf(m)?.toLowerCase().includes(q.toLowerCase())) : msgs), [msgs, q, plain]);
  const byId = useMemo(() => Object.fromEntries(msgs.map((m) => [m.id, m])), [msgs]);

  return (
    <>
      <header className="flex min-h-16 items-center gap-2 border-b bg-panel/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur md:gap-3 md:bg-transparent md:px-4">
        <Button size="icon" variant="ghost" className="shrink-0 md:hidden" onClick={onBack}><ArrowLeft className="h-5 w-5" /></Button>
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-lg font-semibold md:text-base">{title}</h3>
          <div className="flex items-center gap-1 text-[11px] text-muted-foreground"><ShieldCheck className="h-3 w-3" /> End-to-end encrypted</div>
        </div>
        <Button size="icon" variant="ghost" className="shrink-0 md:hidden" onClick={() => setShowSearch((v) => !v)}><Search className="h-5 w-5" /></Button>
        <div className={cn("relative w-48 shrink-0", showSearch ? "absolute inset-x-2 top-[calc(env(safe-area-inset-top)+4.25rem)] z-10 w-auto" : "hidden md:block")}>
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="h-9 rounded-full pl-8" />
        </div>
      </header>
      <div className="flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-4 md:px-4">
        {shown.map((m, i) => {
          const mine = m.sender_id === me;
          const prev = shown[i - 1];
          const head = !prev || prev.sender_id !== m.sender_id;
          const rep = m.reply_to_id ? byId[m.reply_to_id] : null;
          return (
            <div key={m.id} onClick={() => setSel(sel === m.id ? null : m.id)} className={cn("group flex gap-2", mine ? "flex-row-reverse" : "", head && "pt-3")}>
              <div className="w-8">{head && !mine && <button title="Send a direct message" onClick={(e) => { e.stopPropagation(); if (target.kind === "channel" || memberIds.length > 2) onOpenDm(m.sender_id); }}><Avatar name={uname(users[m.sender_id])} url={users[m.sender_id]?.avatar_url} size={32} /></button>}</div>
              <div className={cn("flex max-w-[80%] flex-col md:max-w-[75%]", mine && "items-end")}>
                {head && !mine && <span className="mb-0.5 text-xs font-medium text-muted-foreground">{uname(users[m.sender_id])}</span>}
                <div className={cn("rounded-2xl px-3.5 py-2 text-sm", mine ? "bg-bubble-me text-bubble-me-foreground" : "bg-bubble-them")}>
                  {rep && <div className="mb-1 border-l-2 border-current pl-2 text-xs opacity-60">{uname(users[rep.sender_id])}: {textOf(rep) || "media"}</div>}
                  {!m.encrypted && m.media_url && m.type === "image" && <img src={m.media_url} alt="" className="mb-1 max-h-72 rounded-xl" />}
                  {!m.encrypted && m.media_url && m.type === "video" && <video src={m.media_url} controls className="mb-1 max-h-72 rounded-xl" />}
                  {!m.encrypted && m.media_url && m.type === "file" && <a href={m.media_url} target="_blank" rel="noreferrer" className="underline">Download file</a>}
                  {m.encrypted && payloadOf(m)?.m && <EncMedia m={payloadOf(m)!.m!} kind={m.type} />}
                  {textOf(m) === null ? <p className="flex items-center gap-1 italic opacity-60"><Lock className="h-3 w-3" /> Waiting for the key — it unlocks once the sender opens this chat</p>
                    : textOf(m) ? <p className="whitespace-pre-wrap break-words">{textOf(m)}</p> : null}
                   <span className="mt-0.5 flex items-center justify-end gap-1 text-right text-[10px] opacity-60">
                     {m.edited_at && "edited · "}{new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                     {mine && (() => {
                       const intendedReaders = Object.keys(m.keys ?? {}).filter((id) => id !== me);
                       const readers = intendedReaders.length ? intendedReaders : expectedReaderIds;
                       const read = readers.length > 0 && readers.every((id) => receipts.some((receipt) => receipt.message_id === m.id && receipt.user_id === id));
                       return <CheckCheck aria-label={read ? "Read" : "Delivered"} className={cn("h-3.5 w-3.5", read ? "text-receipt-read opacity-100" : "text-muted-foreground")} />;
                     })()}
                  </span>
                </div>
              </div>
              <div className={cn("flex items-center gap-1 transition-opacity md:opacity-0 md:group-hover:opacity-100", sel === m.id ? "opacity-100" : "hidden md:flex")}>
                {!readOnly && <IconBtn onClick={() => setReply(m)}><Reply className="h-3.5 w-3.5" /></IconBtn>}
                {mine && textOf(m) && <IconBtn onClick={() => { setEditing(m); setText(textOf(m) ?? ""); }}><Pencil className="h-3.5 w-3.5" /></IconBtn>}
                {mine && <IconBtn onClick={async () => { await db.from("messages").delete().eq("id", m.id); setMsgs((c) => c.filter((x) => x.id !== m.id)); }}><Trash2 className="h-3.5 w-3.5" /></IconBtn>}
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {pending ? (
        <div className="border-t bg-panel p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] text-center">
          <p className="mb-3 text-sm text-muted-foreground">{title} wants to message you.</p>
          <div className="flex gap-2">
            <Button variant="secondary" className="flex-1 rounded-full" onClick={() => onRespond(false)}>Decline</Button>
            <Button className="flex-1 rounded-full" onClick={() => onRespond(true)}>Accept</Button>
          </div>
        </div>
      ) : readOnly ? (
        <div className="border-t p-4 text-center text-sm text-muted-foreground">Only admins can post in this channel.</div>
      ) : (
        <div className="border-t bg-panel p-2 pb-[calc(env(safe-area-inset-bottom)+0.5rem)] md:bg-transparent md:p-3">
          {(reply || editing) && (
            <div className="mb-2 flex items-center justify-between rounded-lg bg-muted px-3 py-1.5 text-xs text-muted-foreground">
              {editing ? "Editing message" : `Replying to ${uname(users[reply!.sender_id])}`}
              <button onClick={() => { setReply(null); setEditing(null); setText(""); }}><X className="h-3.5 w-3.5" /></button>
            </div>
          )}
          <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-center gap-2">
            <input ref={fileRef} type="file" hidden accept="image/*,video/*,.pdf,.doc,.docx,.zip" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
            <Button type="button" size="icon" variant="ghost" onClick={() => fileRef.current?.click()}><ImagePlus className="h-5 w-5" /></Button>
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${title}`} className="h-11 rounded-full bg-muted text-base md:text-sm" />
            <Button size="icon" className="h-11 w-11 shrink-0 rounded-full"><Send className="h-4 w-4" /></Button>
          </form>
        </div>
      )}
    </>
  );
}

function IconBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <button onClick={onClick} className="rounded-full p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground">{children}</button>;
}

function UserPickerDialog({ open, group, users, onClose, onDone }: { open: boolean; group: boolean; users: User[]; onClose: () => void; onDone: (ids: string[], name: string) => void }) {
  const [q, setQ] = useState(""); const [sel, setSel] = useState<string[]>([]); const [name, setName] = useState("");
  useEffect(() => { if (open) { setQ(""); setSel([]); setName(""); } }, [open]);
  const list = users.filter((u) => (u.username + (u.display_name ?? "")).toLowerCase().includes(q.toLowerCase()));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{group ? "New group" : "New chat"}</DialogTitle></DialogHeader>
        {group && <Input placeholder="Group name" value={name} onChange={(e) => setName(e.target.value)} />}
        <Input placeholder="Search people" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {list.length === 0 && <p className="p-2 text-sm text-muted-foreground">No people found.</p>}
          {list.map((u) => (
            <button key={u.id} onClick={() => (group ? setSel((s) => (s.includes(u.id) ? s.filter((x) => x !== u.id) : [...s, u.id])) : onDone([u.id], ""))}
              className={cn("flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-accent", sel.includes(u.id) && "bg-accent")}>
              <Avatar name={uname(u)} url={u.avatar_url} size={36} />
              <div><div className="text-sm font-medium">{uname(u)}</div><div className="text-xs text-muted-foreground">@{u.username}</div></div>
            </button>
          ))}
        </div>
        {group && <Button disabled={!name || sel.length === 0} onClick={() => onDone(sel, name)}>Create group ({sel.length})</Button>}
      </DialogContent>
    </Dialog>
  );
}

function ServerDialog({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (sid: string) => void }) {
  const [name, setName] = useState(""); const [code, setCode] = useState("");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Add a server</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Create your own</p>
          <div className="flex gap-2"><Input placeholder="Server name" value={name} onChange={(e) => setName(e.target.value)} />
            <Button disabled={!name} onClick={async () => { const r = await db.rpc("create_server", { _name: name }); if (r.error) { toast.error(r.error.message); return; } setName(""); onDone(r.data); }}>Create</Button></div>
        </div>
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">Or join with an invite code</p>
          <div className="flex gap-2"><Input placeholder="Invite code" value={code} onChange={(e) => setCode(e.target.value)} />
            <Button variant="secondary" disabled={!code} onClick={async () => { const r = await db.rpc("join_server", { _code: code.trim() }); if (r.error) { toast.error(r.error.message); return; } setCode(""); onDone(r.data); }}>Join</Button></div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ChannelDialog({ open, serverId, onClose, onDone }: { open: boolean; serverId: string; onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState(""); const [type, setType] = useState("text");
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>New channel</DialogTitle></DialogHeader>
        <Input placeholder="channel-name" value={name} onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s+/g, "-"))} />
        <div className="flex gap-2">
          {["text", "announcement"].map((t) => <Button key={t} variant={type === t ? "default" : "secondary"} size="sm" onClick={() => setType(t)}>{t === "text" ? "Text" : "Announcement"}</Button>)}
        </div>
        <Button disabled={!name} onClick={async () => { const r = await db.from("channels").insert({ server_id: serverId, name, type, position: 99 }); if (r.error) { toast.error(r.error.message); return; } setName(""); onDone(); }}>Create</Button>
      </DialogContent>
    </Dialog>
  );
}

function ProfileDialog({ open, me, onClose, onDone }: { open: boolean; me?: User | undefined; onClose: () => void; onDone: () => void }) {
  const [dn, setDn] = useState(""); const [about, setAbout] = useState(""); const [avatar, setAvatar] = useState("");
  useEffect(() => { if (open && me) { setDn(me.display_name ?? ""); setAbout(me.about ?? ""); setAvatar(me.avatar_url ?? ""); } }, [open, me]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Your profile</DialogTitle></DialogHeader>
        <div className="flex items-center gap-3"><Avatar name={dn || "?"} url={avatar} size={56} /><span className="text-sm text-muted-foreground">@{me?.username}</span></div>
        <Input placeholder="Display name" value={dn} onChange={(e) => setDn(e.target.value)} />
        <Input placeholder="About" value={about} onChange={(e) => setAbout(e.target.value)} />
        <label className="cursor-pointer text-sm text-muted-foreground hover:text-foreground">
          Change photo
          <input type="file" accept="image/*" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; if (!f || !me) return;
            const path = `${me.id}/avatar-${Date.now()}`;
            const up = await supabase.storage.from("media").upload(path, f); if (up.error) { toast.error(up.error.message); return; }
            const { data } = await supabase.storage.from("media").createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
            setAvatar(data?.signedUrl ?? "");
          }} />
        </label>
        <Button onClick={async () => { const r = await db.from("users").update({ display_name: dn, about, avatar_url: avatar || null }).eq("id", me?.id); if (r.error) { toast.error(r.error.message); return; } onDone(); }}>Save</Button>
      </DialogContent>
    </Dialog>
  );
}

function EncMedia({ m, kind }: { m: NonNullable<Payload["m"]>; kind: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => { decryptFileUrl(m.url, m.key, m.mime).then(setUrl, () => setErr(true)); }, [m.url]);
  if (err) return <p className="text-xs italic opacity-60">Couldn't load attachment</p>;
  if (!url) return <div className="mb-1 h-24 w-40 animate-pulse rounded-xl bg-muted" />;
  if (kind === "image") return <img src={url} alt={m.name} className="mb-1 max-h-72 rounded-xl" />;
  if (kind === "video") return <video src={url} controls className="mb-1 max-h-72 rounded-xl" />;
  return <a href={url} download={m.name} className="underline">Download {m.name}</a>;
}

function UnlockScreen({ me, email, onDone, onSignOut }: { me: string; email: string; onDone: (id: Identity) => void; onSignOut: () => void }) {
  const [pw, setPw] = useState(""); const [busy, setBusy] = useState(false);
  return (
    <main className="bg-grain flex min-h-[100dvh] items-center justify-center px-4">
      <form className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/80 p-8 backdrop-blur" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true);
        const check = await supabase.auth.signInWithPassword({ email, password: pw });
        if (check.error) { setBusy(false); toast.error("Wrong password"); return; }
        try { onDone(await unlockWithPassword(me, pw)); } catch (err) { toast.error(err instanceof Error ? err.message : "Unlock failed"); }
        setBusy(false);
      }}>
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Lock className="h-5 w-5" /></div>
        <h1 className="text-2xl font-bold">Unlock your messages</h1>
        <p className="text-sm text-muted-foreground">Your chats are end-to-end encrypted. Enter your password to unlock them on this device.</p>
        <Input type="password" required placeholder="Password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Button disabled={busy} className="w-full rounded-full">{busy ? "Unlocking…" : "Unlock"}</Button>
        <button type="button" onClick={onSignOut} className="w-full text-sm text-muted-foreground hover:text-foreground">Sign out</button>
      </form>
    </main>
  );
}
