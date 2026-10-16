<script module lang="ts">
  import type { FuzzStoryTheme, FuzzWidth } from "./storyFuzz.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { expect } from "storybook/test";
  import {
    controlBoxes,
    storyHost,
    upgradeInPlace,
  } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import FuzzStoryPairs from "./FuzzStoryPairs.svelte";
  import FuzzStoryScrollList from "./FuzzStoryScrollList.svelte";
  import { FUZZ_WIDTHS } from "./storyFuzz.ts";

  interface RowUpgradeArgs {
    readonly view: "pairs" | "list";
    readonly seed: number;
    readonly count: number;
    readonly width: FuzzWidth;
    readonly mode: "realistic" | "chaos";
    readonly theme: FuzzStoryTheme;
    readonly upgraded: boolean;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Row upgrade",
    render: rowUpgrade,
    args: {
      view: "pairs",
      seed: 0,
      count: 8,
      width: 400,
      mode: "realistic",
      theme: "light",
      upgraded: false,
    },
    argTypes: {
      view: { control: false, table: { disable: true } },
      seed: { control: { type: "number", min: 0, step: 1 } },
      count: { control: { type: "number", min: 1, max: 200, step: 1 } },
      width: { control: "select", options: FUZZ_WIDTHS },
      mode: { control: "inline-radio", options: ["realistic", "chaos"] },
      theme: { control: "inline-radio", options: ["light", "dark"] },
      upgraded: { control: "boolean" },
    },
    parameters: { layout: "fullscreen" },
  });

  const sides = (host: Element, side: "static" | "live") =>
    Array.map(
      Array.fromIterable(host.querySelectorAll(`[data-pair-side="${side}"]`)),
      controlBoxes,
    );

  const upgradeMatchesLive = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const host = await storyHost(canvasElement, "[data-fuzz-pairs] [data-fuzz-pair]").then(
      (pair) => pair.closest("[data-fuzz-pairs]") ?? pair,
    );

    await expect(sides(host, "static")).toEqual(sides(host, "live"));

    const before = sides(host, "static");

    await upgradeInPlace(host);
    await expect(sides(host, "static")).toEqual(before);
  };
</script>

{#snippet rowUpgrade(args: RowUpgradeArgs)}
  {#if args.view === "list"}
    <FuzzStoryScrollList
      seed={args.seed}
      count={args.count}
      width={args.width}
      mode={args.mode}
      theme={args.theme}
    />
  {:else}
    <FuzzStoryPairs
      seed={args.seed}
      count={args.count}
      width={args.width}
      mode={args.mode}
      theme={args.theme}
      upgraded={args.upgraded}
    />
  {/if}
{/snippet}

<Story name="Static and live side by side" play={upgradeMatchesLive} />

<Story
  name="Static and live side by side, chaos"
  args={{ mode: "chaos" }}
  tags={["!test"]}
  play={upgradeMatchesLive}
/>

<Story
  name="24 blocks in a scroll list"
  exportName="ScrollList"
  args={{ view: "list", count: 24 }}
  tags={["!test"]}
/>

<Story
  name="24 chaos blocks in a scroll list"
  exportName="ScrollListChaos"
  args={{ view: "list", count: 24, mode: "chaos" }}
  tags={["!test"]}
/>
