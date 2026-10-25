import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { goto } from "$app/navigation";
import DesktopHandlers from "$lib/components/DesktopHandlers.svelte";

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));
vi.mock("@todesktop/client-core", () => ({
  nativeTheme: { setThemeSource: vi.fn() },
  platform: { todesktop: { isDesktopApp: () => true }, os: { openURL: vi.fn() } },
}));
vi.mock("$lib/hooks", () => ({ useIsDesktop: () => ({ current: true }) }));
vi.mock("$lib/desktopApplicationMenu", () => ({ initDesktopApplicationMenu: vi.fn() }));
vi.mock("$lib/desktopContextMenu", () => ({ initDesktopContextMenu: () => undefined }));

const appLink = (href: string) => {
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.textContent = href;
  document.body.append(anchor);
  onTestFinished(() => anchor.remove());

  return anchor;
};

const handledBeforeBrowser = vi.fn();

const stopNavigation = (event: MouseEvent) => {
  handledBeforeBrowser(event.defaultPrevented);
  event.preventDefault();
};

beforeEach(() => {
  render(DesktopHandlers, { props: { unload: vi.fn() } });
  window.addEventListener("click", stopNavigation);
});

afterEach(() => {
  window.removeEventListener("click", stopNavigation);
  cleanup();
  vi.clearAllMocks();
});

describe("DesktopHandlers", () => {
  it("navigates in place on a plain click of an app link", async () => {
    await fireEvent.click(appLink("/settings"));

    expect(handledBeforeBrowser).toHaveBeenCalledExactlyOnceWith(true);
    expect(goto).toHaveBeenCalledExactlyOnceWith("/settings");
  });

  it.each([
    ["the command key", { metaKey: true }],
    ["the control key", { ctrlKey: true }],
  ])("opens an app link in a new window on a click with %s", async (_label, init) => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    onTestFinished(() => open.mockRestore());
    const link = appLink("/settings?tab=profile#card");

    await fireEvent.click(link, init);

    expect(handledBeforeBrowser).toHaveBeenCalledExactlyOnceWith(true);
    expect(open).toHaveBeenCalledExactlyOnceWith(
      new URL("/settings?tab=profile#card", window.location.origin),
      "_blank",
      "noopener",
    );
    expect(goto).not.toHaveBeenCalled();
  });

  it("leaves shift and option clicks to the shell", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    onTestFinished(() => open.mockRestore());
    const link = appLink("/settings");

    await fireEvent.click(link, { shiftKey: true });
    await fireEvent.click(link, { altKey: true });

    expect(handledBeforeBrowser.mock.calls).toEqual([[false], [false]]);
    expect(open).not.toHaveBeenCalled();
    expect(goto).not.toHaveBeenCalled();
  });

  it("leaves links to other sites alone", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    onTestFinished(() => open.mockRestore());
    const link = appLink("https://example.com/docs");

    await fireEvent.click(link, { metaKey: true });
    await fireEvent.click(link);

    expect(handledBeforeBrowser.mock.calls).toEqual([[false], [false]]);
    expect(open).not.toHaveBeenCalled();
    expect(goto).not.toHaveBeenCalled();
  });
});
