import { describe, expect, it } from "vitest";
import { clipboardImages } from "@/lib/clipboard";
import { fileTooLarge } from "@/lib/limits";

describe("clipboard screenshots", () => {
  it("extracts a Snipping Tool PNG without treating text as a file", () => {
    const screenshot = new File(["png"], "image.png", { type: "image/png" });
    expect(clipboardImages([
      { kind: "string", type: "text/plain", getAsFile: () => null },
      { kind: "file", type: "image/png", getAsFile: () => screenshot },
    ])).toEqual([screenshot]);
  });
  it("keeps normal text paste native", () => {
    expect(clipboardImages([{ kind: "string", type: "text/plain", getAsFile: () => null }])).toEqual([]);
  });
  it("rejects pasted screenshots at 3 MB", () => {
    const screenshot = new File([new Uint8Array(3 * 1024 * 1024)], "image.png", { type: "image/png" });
    expect(fileTooLarge(screenshot)).not.toBeNull();
  });
});