// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { writeClipboardPayload } from "./clipboard";

class FakeClipboardItem {
  readonly data: Record<string, Blob>;

  constructor(data: Record<string, Blob>) {
    this.data = data;
  }
}

const installClipboard = (clipboard: Partial<Clipboard>) => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: clipboard,
  });
  vi.stubGlobal("ClipboardItem", FakeClipboardItem);
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("writeClipboardPayload", () => {
  const payload = {
    html: '<div data-rei-content="1"><strong>Selected</strong></div>',
    text: "Selected",
  };

  it("writes HTML and plain-text clipboard flavors together", async () => {
    const write = vi.fn(async (_items: ClipboardItems) => undefined);
    const writeText = vi.fn(async (_text: string) => undefined);
    installClipboard({ write, writeText });

    await writeClipboardPayload(payload);

    expect(write).toHaveBeenCalledOnce();
    const item = write.mock.calls[0]?.[0][0] as unknown as FakeClipboardItem;
    expect(item.data["text/html"]?.type).toBe("text/html");
    expect(item.data["text/plain"]?.type).toBe("text/plain");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("falls back to plain text when rich clipboard writing fails", async () => {
    const write = vi.fn((_items: ClipboardItems) => Promise.reject(new Error("unsupported")));
    const writeText = vi.fn(async (_text: string) => undefined);
    installClipboard({ write, writeText });

    await writeClipboardPayload(payload);

    expect(writeText).toHaveBeenCalledWith("Selected");
  });
});
