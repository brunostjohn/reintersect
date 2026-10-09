<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PassportTheme } from "#types.ts";
  import { cn, Tooltip } from "@reintersect/ui";
  import { LABEL_FONT_FAMILY, MONO_FONT_FAMILY, PASSPORT_THEMES } from "#render/theme.ts";

  interface Props {
    theme?: PassportTheme;
    phone?: boolean;
    children: Snippet;
  }

  const { theme = "dark", phone = false, children }: Props = $props();

  const palette = $derived(PASSPORT_THEMES[theme]);
</script>

<Tooltip.Provider delayDuration={700}>
  <div class={cn("flex min-h-dvh justify-center bg-neutral-950", phone && "items-center py-6")}>
    <div
      class={cn(
        "relative overflow-hidden @container",
        phone ? "h-[844px] w-[390px] shrink-0" : "h-dvh w-full",
      )}
      class:dark={theme === "dark"}
      style:background-color={palette.ground}
      style:color={palette.fg}
      style:font-family="var(--passport-sans)"
      style:--passport-sans={LABEL_FONT_FAMILY}
      style:--passport-mono={MONO_FONT_FAMILY}
      style:--passport-fg={palette.fg}
      style:--passport-secondary={palette.secondary}
      style:--passport-yours={palette.yours}
      style:--passport-yours-text={palette.yoursText}
      style:--passport-soft={palette.soft}
      style:--passport-grey={palette.grey}
    >
      {@render children()}
    </div>
  </div>
</Tooltip.Provider>
