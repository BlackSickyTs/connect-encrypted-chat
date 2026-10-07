# Fix self-messaging, add block/mute, Discord-style profiles

## 1. Bug fixes
- Hide yourself from people search, the "New message" picker and the "New group" picker.
- Server-side guard: starting a DM with yourself is already rejected; group creation will ignore your own id in the picked list (you are still added automatically as the creator, which is correct).

## 2. Block and mute
- Open anyone's profile card (click their avatar/name) to get **Block** and **Mute** buttons; a "Blocked & muted" list in settings to undo.
- **Block**: they can't start a DM with you or send messages into your DM; their messages are hidden for you in groups and servers; they disappear from your search.
- **Mute**: chat stays, but no unread badge/count and no notification from that person or that chat. Mute works per person and per chat (DM/group/channel).
- Only you can see who you blocked or muted.

## 3. Profile customization (Discord-style)
- **Banner**: upload an image or pick a color/gradient.
- **Accent color** for the profile card.
- **Avatar decoration**: animated ring/frame around the avatar.
- **Profile effect**: animated overlay on the profile card (sparkles, snow, flames, hearts, aurora, glitch, etc.).
- **Nameplate**: animated background behind your name in member lists and chat lists.
- **Pronouns** and the existing bio.
- Ships with **60 prebuilt effects**: 20 profile effects, 20 avatar decorations, 20 nameplates — all built with CSS animation, so they're light, need no image downloads, and work in the Android app.
- New full "Profile settings" screen with a live preview card; your profile card pops up when anyone clicks your avatar.

## Technical details
- Migration: `user_blocks(blocker_id, blocked_id)` and `user_mutes(user_id, target_type, target_id)` tables, owner-only RLS + grants. `start_direct` and the message insert policy reject when either side has blocked the other in a DM. `my_unread_counts` skips muted chats/people.
- `users` gets `banner_url, banner_color, accent_color, pronouns, profile_effect, avatar_decoration, nameplate` (text ids), added to the safe-column grant.
- New `src/lib/cosmetics.ts` registry (id, name, CSS class) + keyframes in `src/styles.css`; components `ProfileCard`, `DecoratedAvatar`, `Nameplate`; new route `/_authenticated/settings`.
- Banner images go into the existing private media bucket (profile images are public profile data, not encrypted, like avatars today).
