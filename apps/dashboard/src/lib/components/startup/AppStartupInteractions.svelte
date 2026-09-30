<script lang="ts">
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import { untrack } from "svelte";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import Composer from "$lib/components/composer/Composer.svelte";
  import { composerState } from "$lib/components/composer/composerState.svelte";
  import DesktopHistoryNavigation from "$lib/components/DesktopHistoryNavigation.svelte";
  import { dialogHandoff } from "$lib/components/dialogHandoff.svelte";
  import CommandPalette from "$lib/components/palette/CommandPalette.svelte";
  import { paletteState } from "$lib/components/palette/paletteState.svelte";
  import { useIdleArmed, useIsDesktop } from "$lib/hooks";
  import { useActiveCircle } from "$lib/stores/activeCircle.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";

  const startup = useAppStartup();
  const activeCircle = useActiveCircle();
  const idleArmed = useIdleArmed();
  const isDesktop = useIsDesktop();
  const startupReady = $derived(startup?.pending === false);
  const startupHotkeyOptions = () => ({ enabled: startupReady });
  const paletteHotkeyOptions = () => ({ enabled: startupReady, ignoreInputs: false });
  const composerMounted = $derived(startupReady && (idleArmed.current || composerState.open));
  const paletteMounted = $derived(startupReady && (idleArmed.current || paletteState.open));

  createHotkey(
    "Shift+N",
    () => {
      composerState.openFrom({
        circleId: activeCircle.circleId ?? undefined,
        entrypoint: "keyboard_shortcut",
      });
    },
    startupHotkeyOptions,
  );

  createHotkey("Mod+,", () => void goto(resolve("/settings")), startupHotkeyOptions);

  createHotkey(
    "Mod+K",
    () => {
      if (dialogHandoff.openPaletteFromComposer()) return;

      paletteState.openFrom({ entrypoint: "keyboard_shortcut" });
    },
    paletteHotkeyOptions,
  );

  $effect(() => {
    if (!startupReady || paletteState.open !== composerState.open) return;

    untrack(() => dialogHandoff.resume());
  });
</script>

{#if startupReady && isDesktop.current}
  <DesktopHistoryNavigation />
{/if}

{#if composerMounted}
  <Composer />
{/if}

{#if paletteMounted}
  <CommandPalette />
{/if}
