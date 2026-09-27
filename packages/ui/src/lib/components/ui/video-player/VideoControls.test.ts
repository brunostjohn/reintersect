import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import VideoControlsTest from "./VideoControls.test.svelte";

afterEach(cleanup);

const BUTTON_SELECTOR = [
  "media-play-button",
  "media-seek-backward-button",
  "media-seek-forward-button",
  "media-mute-button",
  "media-pip-button",
  "media-fullscreen-button",
].join(", ");

const MEDIA_CHROME_MENU_SELECTOR = [
  "media-captions-menu",
  "media-playback-rate-menu",
  "media-settings-menu",
  "media-captions-menu-button",
  "media-playback-rate-menu-button",
  "media-settings-menu-button",
].join(", ");

const ENGLISH_CAPTIONS = "cc:en:English";

const buttonsOf = (container: HTMLElement) => [
  ...container.querySelectorAll<HTMLElement>(BUTTON_SELECTOR),
];

const captureRequests = (container: HTMLElement, type: string) => {
  const details: unknown[] = [];
  const controller = container.querySelector("media-controller");

  controller?.addEventListener(type, (event) => {
    if (event instanceof CustomEvent) details.push(event.detail);
  });

  return details;
};

const openMenu = async (name: string) => {
  const trigger = screen.getByRole("button", { name });

  await fireEvent.pointerDown(trigger, { button: 0, pointerType: "mouse" });

  return trigger;
};

describe("VideoControls", () => {
  it("renders every desktop control without the media-chrome tooltip", () => {
    const { container } = render(VideoControlsTest, { phone: false });
    const buttons = buttonsOf(container);

    expect(buttons.map((button) => button.localName)).toEqual([
      "media-play-button",
      "media-seek-backward-button",
      "media-seek-forward-button",
      "media-mute-button",
      "media-pip-button",
      "media-fullscreen-button",
    ]);
    expect(buttons.every((button) => button.hasAttribute("notooltip"))).toBe(true);
    expect(buttons.every((button) => button.hasAttribute("data-tooltip-trigger"))).toBe(true);
  });

  it("renders every phone control without the media-chrome tooltip", () => {
    const { container } = render(VideoControlsTest, { phone: true });
    const buttons = buttonsOf(container);

    expect(buttons.map((button) => button.localName)).toEqual([
      "media-play-button",
      "media-mute-button",
      "media-fullscreen-button",
    ]);
    expect(buttons.every((button) => button.hasAttribute("notooltip"))).toBe(true);
  });

  it("replaces the media-chrome menus with round menu triggers", () => {
    for (const phone of [false, true]) {
      const { container } = render(VideoControlsTest, { phone, subtitlesList: ENGLISH_CAPTIONS });
      const names = phone ? ["More"] : ["Captions", "Speed"];
      const triggers = names.map((name) => screen.getByRole("button", { name }));

      expect(container.querySelector(MEDIA_CHROME_MENU_SELECTOR)).toBeNull();
      expect(triggers.every((trigger) => trigger.classList.contains("rounded-full"))).toBe(true);
      expect(triggers.every((trigger) => trigger.hasAttribute("data-tooltip-trigger"))).toBe(true);
      expect(triggers.map((trigger) => trigger.getAttribute("keysused"))).toEqual(
        names.map(() => "Enter Space ArrowUp ArrowDown"),
      );

      cleanup();
    }
  });

  it("shows the current rate on the speed trigger", () => {
    render(VideoControlsTest, { phone: false, playbackRate: "1.25" });

    expect(screen.getByRole("button", { name: "Speed" }).textContent?.trim()).toBe("1.25×");
  });

  it("requests the chosen playback rate from the media controller", async () => {
    const { container } = render(VideoControlsTest, { phone: false, playbackRate: "1" });
    const requests = captureRequests(container, "mediaplaybackraterequest");

    await openMenu("Speed");
    await fireEvent.click(await screen.findByRole("menuitemradio", { name: "1.5×" }));

    expect(requests).toEqual([1.5]);
  });

  it("disables the showing captions when Off is chosen", async () => {
    const { container } = render(VideoControlsTest, {
      phone: false,
      subtitlesList: ENGLISH_CAPTIONS,
      subtitlesShowing: ENGLISH_CAPTIONS,
    });
    const disables = captureRequests(container, "mediadisablesubtitlesrequest");
    const shows = captureRequests(container, "mediashowsubtitlesrequest");

    await openMenu("Captions");
    await fireEvent.click(await screen.findByRole("menuitemradio", { name: "Off" }));

    expect(disables).toEqual([[{ kind: "captions", language: "en", label: "English" }]]);
    expect(shows).toEqual([]);
  });

  it("shows the chosen captions track", async () => {
    const { container } = render(VideoControlsTest, {
      phone: false,
      subtitlesList: ENGLISH_CAPTIONS,
    });
    const disables = captureRequests(container, "mediadisablesubtitlesrequest");
    const shows = captureRequests(container, "mediashowsubtitlesrequest");

    await openMenu("Captions");
    await fireEvent.click(await screen.findByRole("menuitemradio", { name: "English" }));

    expect(disables).toEqual([]);
    expect(shows).toEqual([[{ kind: "captions", language: "en", label: "English" }]]);
  });

  it("opens the phone More menu with speed and captions", async () => {
    const { container } = render(VideoControlsTest, {
      phone: true,
      playbackRate: "1",
      subtitlesList: ENGLISH_CAPTIONS,
    });
    const requests = captureRequests(container, "mediaplaybackraterequest");

    await openMenu("More");

    const menu = await screen.findByRole("menu");

    expect(menu.textContent).toContain("Captions");
    expect(container.querySelector("media-controller")?.getAttribute("autohide")).toBe("-1");

    await fireEvent.click(await screen.findByRole("menuitemradio", { name: "2×" }));

    expect(requests).toEqual([2]);
  });

  it("holds the chrome visible while a menu is open", async () => {
    const { container } = render(VideoControlsTest, { phone: false, playbackRate: "1" });
    const controller = container.querySelector("media-controller");

    expect(controller?.getAttribute("autohide")).toBe("2");

    const trigger = await openMenu("Speed");

    await screen.findByRole("menu");

    expect(controller?.getAttribute("autohide")).toBe("-1");

    await fireEvent.keyDown(await screen.findByRole("menu"), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(controller?.getAttribute("autohide")).toBe("2");
  });

  it("restores the chrome autohide when the controls unmount with a menu open", async () => {
    const { container, rerender } = render(VideoControlsTest, { phone: false });
    const controller = container.querySelector("media-controller");

    await openMenu("Speed");
    await screen.findByRole("menu");

    expect(controller?.getAttribute("autohide")).toBe("-1");

    await rerender({ phone: false, controls: false });

    expect(controller?.getAttribute("autohide")).toBe("2");
  });

  it("keeps the seek offset on the seek buttons", () => {
    const { container } = render(VideoControlsTest, { phone: false });

    const offsets = [
      ...container.querySelectorAll("media-seek-backward-button, media-seek-forward-button"),
    ].map((button) => button.getAttribute("seekoffset"));

    expect(offsets).toEqual(["10", "10"]);
  });

  it("slots lucide glyphs into the media-chrome buttons", () => {
    const { container } = render(VideoControlsTest, { phone: false });
    const glyph = (button: string, slot: string) =>
      container.querySelector(`${button} > [slot="${slot}"]`);

    expect(glyph("media-play-button", "play")?.matches("svg.lucide-play.fill-none")).toBe(true);
    expect(glyph("media-play-button", "pause")?.matches("svg.lucide-pause.fill-none")).toBe(true);
    expect(glyph("media-seek-backward-button", "icon")?.textContent?.trim()).toBe("10");
    expect(
      glyph("media-seek-backward-button", "icon")?.querySelector("svg.lucide-rotate-ccw"),
    ).not.toBeNull();
    expect(glyph("media-seek-forward-button", "icon")?.textContent?.trim()).toBe("10");
    expect(
      glyph("media-seek-forward-button", "icon")?.querySelector("svg.lucide-rotate-cw"),
    ).not.toBeNull();
    expect(
      ["off", "low", "medium", "high"].map(
        (slot) =>
          glyph("media-mute-button", slot)
            ?.getAttribute("class")
            ?.match(/lucide-volume[-\w]*/)?.[0],
      ),
    ).toEqual(["lucide-volume-x", "lucide-volume", "lucide-volume-1", "lucide-volume-2"]);
    expect(glyph("media-pip-button", "enter")?.matches("svg.lucide-picture-in-picture-2")).toBe(
      true,
    );
    expect(glyph("media-pip-button", "exit")?.matches("svg.lucide-picture-in-picture")).toBe(true);
    expect(glyph("media-fullscreen-button", "enter")?.matches("svg.lucide-maximize")).toBe(true);
    expect(glyph("media-fullscreen-button", "exit")?.matches("svg.lucide-minimize")).toBe(true);
  });

  it("draws the captions trigger from whether a track is showing", async () => {
    for (const [subtitlesShowing, glyph] of [
      [undefined, "svg.lucide-captions-off"],
      [ENGLISH_CAPTIONS, "svg.lucide-captions"],
    ] as const) {
      render(VideoControlsTest, {
        phone: false,
        subtitlesList: ENGLISH_CAPTIONS,
        subtitlesShowing,
      });

      await waitFor(() =>
        expect(
          screen.getByRole("button", { name: "Captions" }).querySelector(glyph),
        ).not.toBeNull(),
      );
      cleanup();
    }
  });

  it("keeps the islands above the moment row", () => {
    const { container } = render(VideoControlsTest, { phone: false });
    const islands = container.querySelector("media-control-bar")?.parentElement;

    expect(islands?.classList.contains("z-20")).toBe(true);
  });

  it("keeps the time displays out of pointer interaction", () => {
    const { container } = render(VideoControlsTest, { phone: false });
    const displays = [
      ...container.querySelectorAll<HTMLElement>("media-time-display, media-duration-display"),
    ];

    expect(displays).toHaveLength(2);
    expect(displays.every((display) => display.classList.contains("pointer-events-none"))).toBe(
      true,
    );
  });
});
