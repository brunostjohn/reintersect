import { afterEach, describe, expect, it, vi } from "vitest";
import { writePendingUrlToClipboard } from "./appStreamClipboard";

const { copyTextToClipboard } = vi.hoisted(() => ({
  copyTextToClipboard: vi.fn((_text: string) => Promise.resolve()),
}));

vi.mock("@reintersect/ui", () => ({ copyTextToClipboard }));

const URL_VALUE = "https://api.example.com/app-streams/stream-1/secret";

class StubClipboardItem {
  readonly items: Record<string, Promise<Blob>>;

  constructor(items: Record<string, Promise<Blob>>) {
    this.items = items;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
  copyTextToClipboard.mockClear();
});

describe("writePendingUrlToClipboard", () => {
  it("writes a promise-backed item synchronously when ClipboardItem exists", async () => {
    const write = vi.fn((_items: ReadonlyArray<StubClipboardItem>) => Promise.resolve());
    vi.stubGlobal("ClipboardItem", StubClipboardItem);
    vi.stubGlobal("navigator", { clipboard: { write } });

    const { promise, resolve } = Promise.withResolvers<string>();
    const copying = writePendingUrlToClipboard(promise);

    expect(write).toHaveBeenCalledTimes(1);

    resolve(URL_VALUE);
    await copying;

    const [item] = write.mock.calls[0]?.[0] ?? [];
    const blob = await item?.items["text/plain"];

    expect(await blob?.text()).toBe(URL_VALUE);
    expect(blob?.type).toBe("text/plain");
    expect(copyTextToClipboard).not.toHaveBeenCalled();
  });

  it("rejects when the URL request fails", async () => {
    const write = vi.fn(async (items: ReadonlyArray<StubClipboardItem>) => {
      await items[0]?.items["text/plain"];
    });
    vi.stubGlobal("ClipboardItem", StubClipboardItem);
    vi.stubGlobal("navigator", { clipboard: { write } });

    await expect(writePendingUrlToClipboard(Promise.reject(new Error("403")))).rejects.toThrow(
      "403",
    );
  });

  it("copies the resolved text when ClipboardItem is unavailable", async () => {
    vi.stubGlobal("ClipboardItem", undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn() } });

    await writePendingUrlToClipboard(Promise.resolve(URL_VALUE));

    expect(copyTextToClipboard).toHaveBeenCalledWith(URL_VALUE);
  });
});
