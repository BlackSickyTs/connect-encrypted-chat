// Server permission bits — must match the database functions server_base_perms/channel_perms_for.
export const P = {
  VIEW: 1, SEND: 2, ATTACH: 4, LINKS: 8, MANAGE_MESSAGES: 16, MANAGE_CHANNELS: 32, MANAGE_ROLES: 64, KICK: 128, ADMIN: 256, MANAGE_SERVER: 512,
} as const;
export const ALL_PERMS = 1023;
export const DEFAULT_EVERYONE = P.VIEW | P.SEND | P.ATTACH | P.LINKS;

export const PERM_LIST: { bit: number; label: string; hint: string; channel: boolean }[] = [
  { bit: P.VIEW, label: "View channel", hint: "See the channel and read its messages", channel: true },
  { bit: P.SEND, label: "Send messages", hint: "Write in the channel", channel: true },
  { bit: P.ATTACH, label: "Attach files", hint: "Send images, videos, voice notes and files", channel: true },
  { bit: P.LINKS, label: "Embed links", hint: "Show previews for links", channel: true },
  { bit: P.MANAGE_MESSAGES, label: "Manage messages", hint: "Delete other people's messages", channel: true },
  { bit: P.MANAGE_CHANNELS, label: "Manage channels", hint: "Create, edit and delete channels and categories", channel: false },
  { bit: P.MANAGE_ROLES, label: "Manage roles", hint: "Create roles, give them out and edit permissions", channel: false },
  { bit: P.KICK, label: "Kick members", hint: "Remove people from the server", channel: false },
  { bit: P.MANAGE_SERVER, label: "Manage server", hint: "Rename the server", channel: false },
  { bit: P.ADMIN, label: "Administrator", hint: "Every permission, everywhere. Give carefully.", channel: false },
];

export const has = (perms: number, bit: number) => (perms & P.ADMIN) !== 0 || (perms & bit) === bit;

/** Mirrors the database: base role perms, then category overrides, then channel overrides (@everyone first, then the member's roles). */
export function resolvePerms(base: number, everyoneOverride: { allow: number; deny: number } | null, roleOverrides: { allow: number; deny: number }[]) {
  if (base & P.ADMIN) return ALL_PERMS;
  let p = base;
  if (everyoneOverride) p = (p & ~everyoneOverride.deny) | everyoneOverride.allow;
  const a = roleOverrides.reduce((x, o) => x | o.allow, 0);
  const d = roleOverrides.reduce((x, o) => x | o.deny, 0);
  return (p & ~d) | a;
}
