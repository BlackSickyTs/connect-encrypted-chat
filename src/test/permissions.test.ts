import { describe, it, expect } from "vitest";
import { P, resolvePerms, has, DEFAULT_EVERYONE, ALL_PERMS } from "@/lib/permissions";

describe("channel permissions", () => {
  it("a channel deny for @everyone hides the channel", () => {
    expect(has(resolvePerms(DEFAULT_EVERYONE, { allow: 0, deny: P.VIEW }, []), P.VIEW)).toBe(false);
  });
  it("a role allow beats an @everyone deny", () => {
    expect(has(resolvePerms(DEFAULT_EVERYONE, { allow: 0, deny: P.SEND }, [{ allow: P.SEND, deny: 0 }]), P.SEND)).toBe(true);
  });
  it("denying attachments keeps sending allowed", () => {
    const p = resolvePerms(DEFAULT_EVERYONE, { allow: 0, deny: P.ATTACH }, []);
    expect(has(p, P.ATTACH)).toBe(false);
    expect(has(p, P.SEND)).toBe(true);
  });
  it("administrators ignore overrides", () => {
    expect(resolvePerms(P.ADMIN, { allow: 0, deny: P.VIEW }, [])).toBe(ALL_PERMS);
  });
});
