import { describe, it, expect, vi } from "vitest";
const store: { cur?: any } = {};
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { rpc: async (name: string, args: any) => {
    if (name === "get_my_key_backup") return { data: store.cur ? [store.cur] : [], error: null };
    if (name === "set_my_keys") { store.cur = { public_key: args._public_key, key_backup: args._backup, key_salt: args._salt }; return { error: null }; }
    return { error: null };
  } },
}));
import { unlockWithPassword, encryptMessage, decryptMessage, forgetIdentity, shareKey } from "@/lib/e2e";

describe("e2e", () => {
  it("round trips between two users and restores from backup", async () => {
    const alice = await unlockWithPassword("a", "pw-a"); const aliceRow = store.cur; store.cur = undefined;
    const bob = await unlockWithPassword("b", "pw-b"); const bobRow = store.cur;
    const pubs: Record<string, string> = { a: alice.publicKey, b: bob.publicKey };
    const getPub = async (u: string) => pubs[u];
    const e = await encryptMessage(alice, "a", { t: "hello bob" }, [{ id: "b", public_key: bob.publicKey }]);
    expect(e.content).not.toContain("hello");
    expect((await decryptMessage(bob, "b", "a", getPub, e.content, e.keys)).payload.t).toBe("hello bob");
    expect((await decryptMessage(alice, "a", "a", getPub, e.content, e.keys)).payload.t).toBe("hello bob");
    forgetIdentity("b"); store.cur = bobRow;
    await expect(unlockWithPassword("b", "wrong")).rejects.toThrow();
    const bob2 = await unlockWithPassword("b", "pw-b");
    expect((await decryptMessage(bob2, "b", "a", getPub, e.content, e.keys)).payload.t).toBe("hello bob");
    // Carol joins later: Bob (not the sender) shares the key with her.
    store.cur = undefined;
    const carol = await unlockWithPassword("c", "pw-c");
    pubs["c"] = carol.publicKey;
    await expect(decryptMessage(carol, "c", "a", getPub, e.content, e.keys)).rejects.toThrow();
    const { raw } = await decryptMessage(bob2, "b", "a", getPub, e.content, e.keys);
    const keys2 = { ...e.keys, ...(await shareKey(bob2, "b", "a", raw, [{ id: "c", public_key: carol.publicKey }])) };
    expect((await decryptMessage(carol, "c", "a", getPub, e.content, keys2)).payload.t).toBe("hello bob");
    void aliceRow;
  }, 30000);
});
