<script module lang="ts">
  import type { PassportTheme } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChapterNumeral from "./ChapterNumeral.svelte";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import { COUNT_FROM_MS, COUNT_MS } from "./timing";

  interface NumeralOptions {
    elapsedMs: number;
    value?: number;
    size?: "hero" | "stat";
    swatch?: string;
    reducedMotion?: boolean;
    theme?: PassportTheme;
    phone?: boolean;
  }

  const VALUE = 1284;
  const SETTLED_MS = 4000;
  const MID_MS = COUNT_FROM_MS + COUNT_MS / 5;
  const LIGHT = { darkMode: { current: "light" } };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Chapter numeral",
    component: ChapterNumeral,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet numeral(options: NumeralOptions)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <div class="absolute left-10 top-1/2 -translate-y-1/2">
      <ChapterNumeral
        value={options.value ?? VALUE}
        label={m.passport_chapter_territory_numeral()}
        elapsedMs={options.elapsedMs}
        reducedMotion={options.reducedMotion ?? false}
        size={options.size}
        swatch={options.swatch}
      />
    </div>
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Count at zero">{@render numeral({ elapsedMs: 0 })}</Story>

<Story asChild name="Mid count">{@render numeral({ elapsedMs: MID_MS })}</Story>

<Story asChild name="Final">{@render numeral({ elapsedMs: SETTLED_MS })}</Story>

<Story asChild name="Value zero">{@render numeral({ value: 0, elapsedMs: SETTLED_MS })}</Story>

<Story asChild name="Stat with swatch">
  {@render numeral({ elapsedMs: SETTLED_MS, size: "stat", swatch: "var(--passport-yours)" })}
</Story>

<Story asChild name="Reduced motion at the start">
  {@render numeral({ elapsedMs: 0, reducedMotion: true })}
</Story>

<Story asChild name="Light" parameters={LIGHT}>
  {@render numeral({ elapsedMs: SETTLED_MS, theme: "light" })}
</Story>

<Story asChild name="Phone 390, large value">
  {@render numeral({ value: 124_806, elapsedMs: SETTLED_MS, phone: true })}
</Story>
