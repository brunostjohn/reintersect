<script module lang="ts">
  import type { PassportTheme } from "#types.ts";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makePassportFixture, PASSPORT_FIXTURES } from "#fixtures/passportFixtures.ts";
  import { formatMonthYear, formatWeekDate } from "#model/format.ts";
  import { toScene } from "#model/scene.ts";
  import ChaptersOverlayPlayground from "./ChaptersOverlayPlayground.svelte";
  import ReadoutStrip from "./ReadoutStrip.svelte";

  interface StripOptions {
    kind: "cover" | "since" | "week";
    theme?: PassportTheme;
    phone?: boolean;
  }

  const TYPICAL = toScene(makePassportFixture(PASSPORT_FIXTURES.typical));
  const SINCE = m.passport_readout_since({ date: formatMonthYear(TYPICAL.bearer.joinedAtMs) });
  const COVER = [
    { key: "since", text: SINCE },
    { key: "circles", text: m.passport_readout_circles({ count: TYPICAL.readout.circles }) },
    { key: "people", text: m.passport_readout_people({ count: TYPICAL.readout.people }) },
    { key: "things", text: m.passport_readout_things({ count: TYPICAL.readout.things }) },
  ];
  const WEEK = m.passport_readout_week({
    date: formatWeekDate(TYPICAL.weeks[Math.floor(TYPICAL.weeks.length / 2)]),
  });
  const LIGHT = { darkMode: { current: "light" } };

  const { Story } = defineMeta({
    title: "Dashboard/Passport/Story/Readout strip",
    component: ReadoutStrip,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet strip(options: StripOptions)}
  <ChaptersOverlayPlayground theme={options.theme} phone={options.phone}>
    <div class="absolute inset-x-5 top-1/2 max-w-md -translate-y-1/2">
      {#if options.kind === "cover"}
        <ReadoutStrip>
          {#each COVER as item (item.key)}
            <span>{item.text}</span>
          {/each}
        </ReadoutStrip>
      {:else if options.kind === "since"}
        <ReadoutStrip><span>{SINCE}</span></ReadoutStrip>
      {:else}
        <ReadoutStrip muted><span>{WEEK}</span></ReadoutStrip>
      {/if}
    </div>
  </ChaptersOverlayPlayground>
{/snippet}

<Story asChild name="Cover readout">{@render strip({ kind: "cover" })}</Story>

<Story asChild name="Since joining">{@render strip({ kind: "since" })}</Story>

<Story asChild name="Week of, muted">{@render strip({ kind: "week" })}</Story>

<Story asChild name="Light, cover readout" parameters={LIGHT}>
  {@render strip({ kind: "cover", theme: "light" })}
</Story>

<Story asChild name="Phone 390, cover readout">
  {@render strip({ kind: "cover", phone: true })}
</Story>
