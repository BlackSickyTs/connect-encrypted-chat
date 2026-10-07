import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Onyx — Messaging, servers & groups" },
      { name: "description", content: "Private chats, group chats and servers with channels. Sleek, fast, dark." },
      { property: "og:title", content: "Onyx — Messaging, servers & groups" },
      { property: "og:description", content: "Private chats, group chats and servers with channels." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  const nav = useNavigate();
  useEffect(() => { supabase.auth.getSession().then(({ data }) => { if (data.session) nav({ to: "/app", replace: true }); }); }, [nav]);
  return (
    <main className="bg-grain flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <div className="mb-8 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary font-display text-2xl font-bold text-primary-foreground">O</div>
      <h1 className="max-w-2xl text-5xl font-bold md:text-7xl">Talk in the dark.</h1>
      <p className="mt-5 max-w-md text-muted-foreground">
        Direct messages, group chats and servers with channels — one sleek place.
      </p>
      <div className="mt-10 flex gap-3">
        <Button asChild size="lg" className="rounded-full px-8"><Link to="/app">Open Onyx</Link></Button>
        <Button asChild size="lg" variant="outline" className="rounded-full px-8"><Link to="/auth">Sign in</Link></Button>
      </div>
    </main>
  );
}
