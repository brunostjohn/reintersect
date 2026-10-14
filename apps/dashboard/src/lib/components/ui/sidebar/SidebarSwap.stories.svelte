<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import SidebarSwapPlayground from "./SidebarSwapPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Sidebar/Settings swap",
    component: SidebarSwapPlayground,
    parameters: { layout: "fullscreen" },
    argTypes: {
      pauseAtMs: { control: { type: "range", min: 0, max: 300, step: 10 } },
      playbackRate: { control: { type: "range", min: 0.05, max: 1, step: 0.05 } },
      busyMs: { control: { type: "range", min: 0, max: 600, step: 20 } },
    },
  });

  type Contents = "app" | "settings";

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  interface HeldFrame {
    readonly to: Contents;
    readonly leaving: readonly [number, number];
    readonly arriving: readonly [number, number];
    readonly leavingBlur: readonly [number, number];
  }

  const OTHER_SIDE = { app: "settings", settings: "app" } as const;

  const swapOf = (canvasElement: HTMLElement) =>
    canvasElement.querySelector<HTMLElement>("[data-sidebar-swap]");

  const layers = (canvasElement: HTMLElement) =>
    Array.from(canvasElement.querySelectorAll<HTMLElement>("[data-sidebar-swap-layer]"));

  const layerOf = (canvasElement: HTMLElement, contents: Contents) =>
    canvasElement.querySelector<HTMLElement>(`[data-sidebar-swap-layer="${contents}"]`);

  const running = (canvasElement: HTMLElement) =>
    layers(canvasElement).flatMap((layer) => layer.getAnimations());

  const edges = (canvasElement: HTMLElement) =>
    ["[data-story-sidebar-frame]", "[data-story-page]"].map((selector) => {
      const box = canvasElement.querySelector(selector)?.getBoundingClientRect();

      return [box?.left, box?.width, box?.height];
    });

  const expectUnfocusable = (layer: HTMLElement | null) => {
    const before = document.activeElement;
    const candidate = layer?.querySelector<HTMLElement>("a[href], button:not([disabled])");

    candidate?.focus();

    expect(candidate).toBeTruthy();
    expect(document.activeElement).toBe(before);
  };

  const expectAtRest = (canvasElement: HTMLElement, contents: Contents) => {
    const shown = layerOf(canvasElement, contents);
    const hidden = layerOf(canvasElement, OTHER_SIDE[contents]);

    expect(layers(canvasElement)).toHaveLength(2);
    expect(swapOf(canvasElement)?.dataset.sidebarSwapShown).toBe(contents);
    expect(swapOf(canvasElement)?.hasAttribute("data-sidebar-swap-moving")).toBe(false);
    expect(shown?.closest("[inert], [aria-hidden='true']")).toBeNull();
    expect(hidden?.hasAttribute("inert")).toBe(false);
    expect(hidden?.getAttribute("aria-hidden")).toBe("true");
    expect(hidden && getComputedStyle(hidden).getPropertyValue("content-visibility")).toBe(
      "hidden",
    );
    expect(hidden && getComputedStyle(hidden).visibility).toBe("hidden");
    expect(hidden && getComputedStyle(hidden).pointerEvents).toBe("auto");
    expect(shown && getComputedStyle(shown).zIndex).toBe("1");
    expect(running(canvasElement)).toHaveLength(0);

    if (contents === "app") {
      expect(hidden?.childElementCount).toBe(0);
      return;
    }

    expectUnfocusable(hidden);
  };

  const settlesOn = (canvasElement: HTMLElement, contents: Contents) =>
    waitFor(() => expectAtRest(canvasElement, contents));

  const slides = (canvasElement: HTMLElement) =>
    waitFor(() =>
      expect(swapOf(canvasElement)?.hasAttribute("data-sidebar-swap-moving")).toBe(true),
    );

  const settingsRow = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("button", { name: m.common_labels_settings() });

  const backButton = (canvasElement: HTMLElement) =>
    within(canvasElement).getByRole("button", { name: m.common_actions_back_to_app() });

  const openSettings = (canvasElement: HTMLElement) => userEvent.click(settingsRow(canvasElement));

  const backToApp = (canvasElement: HTMLElement) => userEvent.click(backButton(canvasElement));

  const entersSettings = async ({ canvasElement }: PlayContext) => {
    const before = edges(canvasElement);

    await openSettings(canvasElement);
    await slides(canvasElement);
    await settlesOn(canvasElement, "settings");
    await expect(edges(canvasElement)).toEqual(before);
  };

  const goesBackToTheApp = async ({ canvasElement }: PlayContext) => {
    const before = edges(canvasElement);

    await backToApp(canvasElement);
    await slides(canvasElement);
    await settlesOn(canvasElement, "app");
    await expect(edges(canvasElement)).toEqual(before);
  };

  const goesThereAndBack = async ({ canvasElement }: PlayContext) => {
    await openSettings(canvasElement);
    await settlesOn(canvasElement, "settings");
    await backToApp(canvasElement);
    await settlesOn(canvasElement, "app");
  };

  const mountsSettingsOnDemand = async ({ canvasElement }: PlayContext) => {
    await expect(layerOf(canvasElement, "settings")?.childElementCount).toBe(0);
    await openSettings(canvasElement);
    await waitFor(() =>
      expect(layerOf(canvasElement, "settings")?.childElementCount).toBeGreaterThan(0),
    );
    await slides(canvasElement);
    await settlesOn(canvasElement, "settings");
    await backToApp(canvasElement);
    await settlesOn(canvasElement, "app");
  };

  const turnsStraightBack = async ({ canvasElement }: PlayContext) => {
    await openSettings(canvasElement);
    await backToApp(canvasElement);
    await settlesOn(canvasElement, "app");
    await openSettings(canvasElement);
    await settlesOn(canvasElement, "settings");
  };

  const cutsAcross = async (canvasElement: HTMLElement, contents: Contents) => {
    await waitFor(() => expect(swapOf(canvasElement)?.dataset.sidebarSwapShown).toBe(contents));
    expect(swapOf(canvasElement)?.hasAttribute("data-sidebar-swap-instant")).toBe(true);
    expect(running(canvasElement)).toHaveLength(0);
    await settlesOn(canvasElement, contents);
  };

  const cutsAcrossFromTheKeyboard = async ({ canvasElement }: PlayContext) => {
    settingsRow(canvasElement).focus();
    await userEvent.keyboard("{Enter}");
    await cutsAcross(canvasElement, "settings");
    await waitFor(() =>
      expect(document.activeElement?.textContent?.trim()).toBe(m.common_labels_profile()),
    );

    backButton(canvasElement).focus();
    await userEvent.keyboard("{Enter}");
    await cutsAcross(canvasElement, "app");
    await waitFor(() =>
      expect(document.activeElement?.textContent?.trim()).toBe(m.sidebar_nav_home()),
    );
  };

  const opacityOf = (canvasElement: HTMLElement, contents: Contents) => {
    const layer = layerOf(canvasElement, contents);

    return layer === null ? Number.NaN : Number(getComputedStyle(layer).opacity);
  };

  const blurOf = (canvasElement: HTMLElement, contents: Contents) => {
    const layer = layerOf(canvasElement, contents);
    const filter = layer === null ? "" : getComputedStyle(layer).filter;

    return filter === "none" ? 0 : Number.parseFloat(filter.replace("blur(", ""));
  };

  const expectWithin = (value: number, [low, high]: readonly [number, number]) => {
    expect(value).toBeGreaterThanOrEqual(low);
    expect(value).toBeLessThanOrEqual(high);
  };

  const holdsMidSwap =
    ({ to, leaving, arriving, leavingBlur }: HeldFrame) =>
    async ({ canvasElement }: PlayContext) => {
      await (to === "settings" ? openSettings(canvasElement) : backToApp(canvasElement));
      await waitFor(() => {
        const animations = running(canvasElement);

        expect(animations.length).toBeGreaterThan(0);
        expect(animations.every(({ playState }) => playState === "paused")).toBe(true);
      });

      expectWithin(opacityOf(canvasElement, OTHER_SIDE[to]), leaving);
      expectWithin(opacityOf(canvasElement, to), arriving);
      expectWithin(blurOf(canvasElement, OTHER_SIDE[to]), leavingBlur);
      expect(blurOf(canvasElement, to)).toBe(0);
    };

  const arrivesSharpWhileBusy = async ({ canvasElement }: PlayContext) => {
    await openSettings(canvasElement);
    await slides(canvasElement);

    expect(blurOf(canvasElement, "settings")).toBe(0);

    await settlesOn(canvasElement, "settings");
    await backToApp(canvasElement);
    await slides(canvasElement);

    expect(blurOf(canvasElement, "app")).toBe(0);

    await settlesOn(canvasElement, "app");
  };

  const playsSlowly = async ({ canvasElement }: PlayContext) => {
    await openSettings(canvasElement);
    await waitFor(() => {
      const animations = running(canvasElement);

      expect(animations.length).toBeGreaterThan(0);
      expect(animations.every(({ playbackRate }) => playbackRate === 0.1)).toBe(true);
    });
  };

  const staysOnTheAppContents = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await openSettings(canvasElement);
    await expect(
      await canvas.findByRole("heading", { name: m.common_labels_profile() }),
    ).toBeVisible();
    await expect(settingsRow(canvasElement)).toBeVisible();
    await expect(layers(canvasElement)).toHaveLength(0);
  };
</script>

<Story
  name="App contents on first load"
  play={({ canvasElement }) => expectAtRest(canvasElement, "app")}
/>

<Story
  name="Settings contents on a direct load"
  args={{ startInSettings: true }}
  play={({ canvasElement }) => expectAtRest(canvasElement, "settings")}
/>

<Story name="Entering settings" play={entersSettings} />

<Story name="Back to the app" args={{ startInSettings: true }} play={goesBackToTheApp} />

<Story name="There and straight back" play={turnsStraightBack} />

<Story name="Settings tree mounts only for the swap" play={mountsSettingsOnDemand} />

<Story name="Reduced motion" args={{ reducedMotion: true }} play={goesThereAndBack} />

<Story name="From the keyboard, without motion" play={cutsAcrossFromTheKeyboard} />

<Story
  name="Paused 20 ms in, the leaving side already soft"
  args={{ pauseAtMs: 20 }}
  play={holdsMidSwap({
    to: "settings",
    leaving: [0.72, 0.92],
    arriving: [0.08, 0.28],
    leavingBlur: [1, 1.45],
  })}
/>

<Story
  name="Paused 40 ms into the swap"
  args={{ pauseAtMs: 40 }}
  play={holdsMidSwap({
    to: "settings",
    leaving: [0.55, 0.76],
    arriving: [0.24, 0.45],
    leavingBlur: [1.55, 1.95],
  })}
/>

<Story
  name="Paused 60 ms in, at the crossfade midpoint"
  args={{ pauseAtMs: 60 }}
  play={holdsMidSwap({
    to: "settings",
    leaving: [0.4, 0.62],
    arriving: [0.38, 0.6],
    leavingBlur: [1.8, 2],
  })}
/>

<Story
  name="Paused 100 ms into the swap"
  args={{ pauseAtMs: 100 }}
  play={holdsMidSwap({
    to: "settings",
    leaving: [0.17, 0.38],
    arriving: [0.62, 0.83],
    leavingBlur: [1.9, 2],
  })}
/>

<Story
  name="Paused 180 ms into the swap"
  args={{ pauseAtMs: 180 }}
  play={holdsMidSwap({
    to: "settings",
    leaving: [0, 0.1],
    arriving: [0.9, 1],
    leavingBlur: [1.9, 2],
  })}
/>

<Story
  name="Back to the app, paused 60 ms in"
  args={{ startInSettings: true, pauseAtMs: 60 }}
  play={holdsMidSwap({
    to: "app",
    leaving: [0.4, 0.62],
    arriving: [0.38, 0.6],
    leavingBlur: [1.8, 2],
  })}
/>

<Story name="Slow motion at 10%" args={{ playbackRate: 0.1 }} play={playsSlowly} />

<Story
  name="Busy main thread, like a route render"
  args={{ busyMs: 240 }}
  play={arrivesSharpWhileBusy}
/>

<Story
  name="Tablet and below keeps the app contents"
  args={{ docked: false }}
  play={staysOnTheAppContents}
/>
