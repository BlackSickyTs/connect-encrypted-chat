import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ insert: vi.fn(), encrypt: vi.fn(), upload: vi.fn(), result: null as null | ((value: unknown) => void) }));
vi.mock("@/integrations/supabase/client", () => {
  const channel = { on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() };
  return { supabase: {
    channel: () => channel, removeChannel: vi.fn(),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    from: (table: string) => {
      if (table === "users") return { select: () => ({ in: () => Promise.resolve({ data: [{ id: "me", public_key: "key" }] }) }) };
      if (table === "message_receipts") return { select: () => ({ in: () => Promise.resolve({ data: [] }) }) };
      return {
        select: () => ({ eq: () => ({ order: () => ({ limit: () => Promise.resolve({ data: [] }) }) }) }),
        insert: (row: unknown) => { mocks.insert(row); return { select: () => ({ single: () => new Promise((resolve) => { mocks.result = resolve; }) }) }; },
      };
    },
    storage: { from: () => ({ upload: mocks.upload, createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: "https://example.com/encrypted" } }) }) },
  } };
});
vi.mock("@/lib/e2e", () => ({
  encryptMessage: mocks.encrypt,
  encryptFile: vi.fn().mockResolvedValue({ blob: new Blob(["encrypted"]), key: "file-key" }),
  decryptMessage: vi.fn(), shareKey: vi.fn(), loadIdentity: vi.fn(), unlockWithPassword: vi.fn(), forgetIdentity: vi.fn(), decryptFileUrl: vi.fn().mockResolvedValue("blob:example"),
}));
vi.mock("@/components/link-preview", () => ({ Linkified: ({ text }: { text: string }) => text, linksIn: () => [], LinkPreviewCard: () => null }));
import { ChatPane } from "@/routes/_authenticated/app";

function mount() {
  return render(<ChatPane target={{ kind: "conv", id: "chat" }} me="me" users={{}} identity={{} as never} memberIds={["me"]} onOpenDm={vi.fn()} onOpenProfile={vi.fn()} title="Friend" icon={null} readOnly={false} pending={false} onRespond={vi.fn()} onBack={vi.fn()} onRead={vi.fn()} />);
}
beforeEach(() => {
  mocks.insert.mockReset(); mocks.result = null;
  mocks.encrypt.mockReset().mockResolvedValue({ content: "ciphertext", keys: { me: "wrapped-key" } });
  mocks.upload.mockReset().mockResolvedValue({ error: null });
  Element.prototype.scrollIntoView = vi.fn();
  URL.createObjectURL = vi.fn().mockReturnValue("blob:preview"); URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);
describe("outgoing messages", () => {
  it("shows the draft immediately, sends ciphertext only, and replaces rather than duplicates on confirmation", async () => {
    const view = mount();
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "private hello" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(screen.getByText("private hello")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledOnce());
    const row = mocks.insert.mock.calls[0]?.[0];
    expect(row.content).toBe("ciphertext");
    expect(row.local).toBeUndefined();
    expect(JSON.stringify(row)).not.toContain("private hello");
    await act(async () => mocks.result?.({ data: { ...row, created_at: new Date().toISOString() }, error: null }));
    await waitFor(() => expect(view.container.querySelectorAll('[data-status="sent"]')).toHaveLength(1));
    expect(screen.getAllByText("private hello")).toHaveLength(1);
  });
  it("retains failed messages and retries using the same ID", async () => {
    mount();
    fireEvent.change(screen.getByRole("textbox", { name: "Message" }), { target: { value: "retry me" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledOnce());
    const first = mocks.insert.mock.calls[0]?.[0];
    await act(async () => mocks.result?.({ error: { message: "offline" } }));
    fireEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(mocks.insert).toHaveBeenCalledTimes(2));
    expect(mocks.insert.mock.calls[1]?.[0].id).toBe(first.id);
  });
  it("pastes a screenshot as a removable draft, then encrypts before upload", async () => {
    mount();
    const image = new File(["screenshot"], "image.png", { type: "image/png" });
    fireEvent.paste(screen.getByRole("textbox", { name: "Message" }), { clipboardData: { items: [{ kind: "file", type: "image/png", getAsFile: () => image }] } });
    expect(screen.getByRole("img", { name: "Attachment preview" })).toBeInTheDocument();
    expect(mocks.upload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(mocks.upload).toHaveBeenCalledOnce());
    expect(mocks.upload.mock.calls[0]?.[1]).not.toBe(image);
    await waitFor(() => expect(mocks.encrypt).toHaveBeenCalled());
    expect(mocks.encrypt.mock.calls[0]?.[2].m.name).toBe("image.png");
  });
});