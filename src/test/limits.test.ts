import { describe, expect, it } from "vitest";
import { fileTooLarge, firstLink, MAX_FILE_BYTES } from "@/lib/limits";

describe("upload size limit", () => {
  it("allows files under 3 MB", () => {
    expect(fileTooLarge({ size: 3 * 1024 * 1024 - 1 })).toBeNull();
  });
  it("rejects files of 3 MB or more", () => {
    expect(fileTooLarge({ size: MAX_FILE_BYTES })).not.toBeNull();
    expect(fileTooLarge({ size: 10 * 1024 * 1024 })).not.toBeNull();
  });
});

describe("link detection", () => {
  it("finds the link in a message", () => {
    expect(firstLink("check https://www.gracenodes.cloud, nice")).toBe("https://www.gracenodes.cloud");
    expect(firstLink("no link here")).toBeNull();
  });
});
