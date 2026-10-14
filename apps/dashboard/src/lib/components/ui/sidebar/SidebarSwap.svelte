<script module lang="ts">
  const SWAP_MS = 210;
  const FADE_MS = 120;
  const BLUR_MS = 120;
  const SETTLE_MARGIN_MS = 60;
  const MODIFIER_KEYS = new Set(["Shift", "Meta", "Control", "Alt", "AltGraph", "CapsLock", "Fn"]);

  interface SwapMotion {
    readonly settleMs: number;
  }
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { watch } from "runed";
  import { on } from "svelte/events";
  import { prefersReducedMotion } from "svelte/motion";
  import { SvelteSet } from "svelte/reactivity";
  import { provideSidebarSwap } from "./sidebarSwapContext.svelte";
  import { afterNextPaint, landSidebarFocus } from "./sidebarSwapNavigation.ts";

  interface Props {
    inSettings: boolean;
    docked: boolean;
    appUrl?: URL;
    app: Snippet;
    settings: Snippet;
    instant?: boolean;
    reducedMotion?: boolean;
  }

  const {
    inSettings,
    docked,
    appUrl,
    app,
    settings,
    instant = false,
    reducedMotion,
  }: Props = $props();

  let appLayer = $state<HTMLElement | null>(null);
  let settingsLayer = $state<HTMLElement | null>(null);
  let lastInput = $state<"keyboard" | "pointer">("pointer");
  let skipMotion = $state(false);
  let motion = $state.raw<SwapMotion | null>(null);
  let departure = $state.raw<URL | undefined>(undefined);

  const settingsArms = new SvelteSet<symbol>();

  const shownSide = $derived(inSettings ? "settings" : "app");
  const still = $derived(reducedMotion ?? prefersReducedMotion.current);
  const longestMs = $derived(still ? FADE_MS : SWAP_MS);
  const settingsMounted = $derived(inSettings || settingsArms.size > 0 || motion !== null);

  provideSidebarSwap({
    get appHidden() {
      return docked && inSettings;
    },
    get appStill() {
      return docked && (inSettings || motion !== null);
    },
    get appDeparture() {
      return docked && inSettings && motion !== null ? departure : undefined;
    },
    armSettings: () => {
      const arm = Symbol();

      settingsArms.add(arm);
      return () => {
        settingsArms.delete(arm);
      };
    },
  });

  const noteKey = (event: KeyboardEvent) => {
    if (!MODIFIER_KEYS.has(event.key)) lastInput = "keyboard";
  };

  const notePointer = () => {
    lastInput = "pointer";
  };

  const settle = (event: TransitionEvent & { currentTarget: HTMLElement }) => {
    if (event.target !== event.currentTarget || event.propertyName !== "opacity") return;
    if (event.currentTarget.dataset.sidebarSwapLayer !== shownSide) return;

    motion = null;
  };

  $effect(() => {
    if (motion === null) return;

    const timer = setTimeout(() => {
      motion = null;
    }, motion.settleMs);

    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!docked) return;

    const offKeys = on(window, "keydown", noteKey, { capture: true, passive: true });
    const offPointers = on(window, "pointerdown", notePointer, { capture: true, passive: true });

    return () => {
      offKeys();
      offPointers();
    };
  });

  watch.pre(
    () => inSettings,
    (next, previous) => {
      if (next === previous) return;

      const outgoing = next ? appLayer : settingsLayer;
      const incoming = next ? settingsLayer : appLayer;

      skipMotion = instant || lastInput === "keyboard";
      motion = docked && !skipMotion ? { settleMs: longestMs + SETTLE_MARGIN_MS } : null;
      departure = next ? appUrl : undefined;

      const focused = document.activeElement;

      if (!(focused instanceof HTMLElement && outgoing?.contains(focused))) return;

      focused.blur();

      if (!skipMotion) return;

      void afterNextPaint().then(() => {
        const active = document.activeElement;

        if (active === document.body || outgoing.contains(active)) landSidebarFocus(incoming);
      });
    },
    { lazy: true },
  );
</script>

{#if docked}
  <div
    class="relative h-full w-full overflow-clip"
    data-sidebar-swap=""
    data-sidebar-swap-shown={shownSide}
    data-sidebar-swap-moving={motion === null ? undefined : ""}
    data-sidebar-swap-still={still ? "" : undefined}
    data-sidebar-swap-instant={skipMotion ? "" : undefined}
    data-sidebar-swap-input={lastInput}
    style:--sidebar-swap-duration="{SWAP_MS}ms"
    style:--sidebar-swap-fade="{FADE_MS}ms"
    style:--sidebar-swap-blur="{BLUR_MS}ms"
  >
    <div
      bind:this={appLayer}
      class="absolute inset-0"
      data-sidebar-swap-layer="app"
      aria-hidden={inSettings}
      ontransitionend={settle}
    >
      {@render app()}
    </div>
    <div
      bind:this={settingsLayer}
      class="absolute inset-0"
      data-sidebar-swap-layer="settings"
      aria-hidden={!inSettings}
      ontransitionend={settle}
    >
      {#if settingsMounted}
        {@render settings()}
      {/if}
    </div>
  </div>
{:else}
  {@render app()}
{/if}

<style>
  [data-sidebar-swap] {
    --swap-duration: var(--sidebar-swap-duration);
    --swap-blur-duration: var(--sidebar-swap-blur);
    --swap-shift: 12px;
    --swap-blur: 2px;
    --swap-slide-ease: cubic-bezier(0, 0, 0.58, 1);
    --swap-fade-ease: cubic-bezier(0.5, 1, 0.89, 1);
    --swap-blur-ease: cubic-bezier(0.23, 1, 0.32, 1);
  }

  [data-sidebar-swap-still] {
    --swap-duration: var(--sidebar-swap-fade);
  }

  [data-sidebar-swap-moving]::after {
    content: "";
    position: absolute;
    inset: 0;
    z-index: 2;
  }

  [data-sidebar-swap-layer] {
    will-change: opacity;
    transition-property: transform, opacity;
    transition-duration: var(--swap-duration);
    transition-timing-function: var(--swap-slide-ease), var(--swap-fade-ease);
  }

  [data-sidebar-swap-shown="app"] > [data-sidebar-swap-layer="app"],
  [data-sidebar-swap-shown="settings"] > [data-sidebar-swap-layer="settings"] {
    z-index: 1;
  }

  [data-sidebar-swap-shown="settings"] > [data-sidebar-swap-layer="app"],
  [data-sidebar-swap-shown="app"] > [data-sidebar-swap-layer="settings"] {
    opacity: 0;
    filter: blur(var(--swap-blur));
    visibility: hidden;
    content-visibility: hidden;
    transition-property: transform, opacity, filter, visibility, content-visibility;
    transition-duration:
      var(--swap-duration), var(--swap-duration), var(--swap-blur-duration), 0s, 0s;
    transition-delay: 0s, 0s, 0s, var(--swap-duration), var(--swap-duration);
    transition-timing-function:
      var(--swap-slide-ease), var(--swap-fade-ease), var(--swap-blur-ease), linear, linear;
    transition-behavior: allow-discrete;
  }

  [data-sidebar-swap-shown="settings"] > [data-sidebar-swap-layer="app"] {
    transform: translateX(calc(-1 * var(--swap-shift)));
  }

  [data-sidebar-swap-shown="app"] > [data-sidebar-swap-layer="settings"] {
    transform: translateX(var(--swap-shift));
  }

  [data-sidebar-swap-moving] > [data-sidebar-swap-layer] {
    will-change: transform, opacity;
  }

  [data-sidebar-swap-still] > [data-sidebar-swap-layer] {
    transform: none;
    filter: none;
  }

  [data-sidebar-swap-instant] > [data-sidebar-swap-layer] {
    transition: none;
  }
</style>
