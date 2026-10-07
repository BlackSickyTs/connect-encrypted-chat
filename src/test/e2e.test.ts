import { describe, it, expect, vi } from "vitest";
const store: Record<string, any> = {};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async (name: string, args: any) => {
    if (name === "get_my_key_backup") return { data: store.cur ? [store.cur] : [], error: null };
    if (name === "set_my_keys") { store.cur = { public_key: args._public_key, key_backup: args._backup, key_salt: args._salt }; return { error: null }; }
    return { error: null };
  } },
}));
import { unlockWithPassword, encryptMessage, decryptMessage, forgetIdentity } from "@/lib/e2e";

describe("e2e", () => {
  it("round trips between two users and restores from backup", async () => {
    const alice = await unlockWithPassword("a", "pw-a"); const aliceRow = store.cur; store.cur = undefined;
    const bob = await unlockWithPassword("b", "pw-b"); const bobRow = store.cur;
    const e = await encryptMessage(alice, "a", { t: "hello bob" }, [{ id: "b", public_key: bob.publicKey }]);
    expect(e.content).not.toContain("hello");
    expect((await decryptMessage(bob, "b", alice.publicKey, e.content, e.keys)).t).toBe("hello bob");
    expect((await decryptMessage(alice, "a", alice.publicKey, e.content, e.keys)).t).toBe("hello bob");
    forgetIdentity("b"); store.cur = bobRow;
    await expect(unlockWithPassword("b", "wrong")).rejects.toThrow();
    const bob2 = await unlockWithPassword("b", "pw-b");
    expect((await decryptMessage(bob2, "b", alice.publicKey, e.content, e.keys)).t).toBe("hello bob");
    void aliceRow;
  }, 30000);
});
