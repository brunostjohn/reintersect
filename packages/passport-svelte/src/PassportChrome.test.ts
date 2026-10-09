import { m } from "@reintersect/copy/messages";
import { fireEvent, render, screen } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";
import PassportChromeHarness from "./PassportChromeHarness.test.svelte";

const shareButton = () => screen.queryByRole("button", { name: m.passport_share() });

describe("PassportChrome share pill", () => {
  it.each(["cover", "map"] as const)("shows Share before Close on the %s", async (mode) => {
    const onShare = vi.fn();

    render(PassportChromeHarness, { mode, onClose: vi.fn(), onShare });

    const share = shareButton();
    const close = screen.getByRole("button", { name: m.passport_close() });

    expect(share).not.toBeNull();
    expect(share?.compareDocumentPosition(close)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    if (share !== null) await fireEvent.click(share);

    expect(onShare).toHaveBeenCalledOnce();
  });

  it("keeps Share out of the story", () => {
    render(PassportChromeHarness, { mode: "story", onClose: vi.fn(), onShare: vi.fn() });

    expect(shareButton()).toBeNull();
  });

  it.each(["cover", "map"] as const)("renders no Share on the %s without onShare", (mode) => {
    render(PassportChromeHarness, { mode, onClose: vi.fn() });

    expect(shareButton()).toBeNull();
    expect(screen.getByRole("button", { name: m.passport_close() })).not.toBeNull();
  });
});
