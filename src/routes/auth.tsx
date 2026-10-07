import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { unlockWithPassword } from "@/lib/e2e";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — Onyx" },
      { name: "description", content: "Sign in or create your Onyx account." },
      { property: "og:title", content: "Sign in — Onyx" },
      { property: "og:description", content: "Sign in or create your Onyx account." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { supabase.auth.getSession().then(({ data }) => { if (data.session) nav({ to: "/app", replace: true }); }); }, [nav]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const res =
      mode === "in"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              emailRedirectTo: window.location.origin + "/app",
              data: { username: username || undefined, display_name: username || undefined },
            },
          });
    if (res.error) { setBusy(false); toast.error(res.error.message); return; }
    if (mode === "up" && !res.data.session) { setBusy(false); toast.success("Check your email to confirm your account."); return; }
    try {
      await supabase.rpc("ensure_my_profile" as never);
      if (res.data.user) await unlockWithPassword(res.data.user.id, password);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't set up encryption");
    }
    setBusy(false);
    nav({ to: "/app" });
  }

  return (
    <main className="bg-grain flex min-h-screen items-center justify-center px-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-3xl border bg-card/80 p-8 backdrop-blur">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary font-display text-xl font-bold text-primary-foreground">O</div>
        <h1 className="text-2xl font-bold">{mode === "in" ? "Welcome back" : "Create account"}</h1>
        {mode === "up" && <Input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />}
        <Input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <Input type="password" required minLength={6} placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Button disabled={busy} className="w-full rounded-full">{mode === "in" ? "Sign in" : "Sign up"}</Button>
        <button type="button" onClick={() => setMode(mode === "in" ? "up" : "in")} className="w-full text-sm text-muted-foreground hover:text-foreground">
          {mode === "in" ? "No account? Sign up" : "Have an account? Sign in"}
        </button>
      </form>
    </main>
  );
}
