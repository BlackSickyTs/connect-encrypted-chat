<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## Project rules
- Messages are end-to-end encrypted client-side (src/lib/e2e.ts): never write plaintext message content or media to the database/storage; why: the server must never be able to read chats.
- The `users` table exposes only safe columns via column grants; read private key backups only through the `get_my_key_backup` RPC; why: emails, password hashes and key backups must stay private.
- Conversation lists come from the `my_conversations` RPC; why: it reliably returns every DM/group the user belongs to.
- The Android app is a Capacitor shell (capacitor.config.ts) loading the published web app; why: one codebase serves web and mobile.
- Outgoing drafts stay in client-only message fields and use the same UUID through confirmation; why: immediate display and retries must not duplicate rows or store plaintext.
- Profile bundles are catalog entries composed of existing profile fields; why: coordinated cosmetics need no new storage or permissions.
