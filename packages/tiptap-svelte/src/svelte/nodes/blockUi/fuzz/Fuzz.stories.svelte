<script module lang="ts">
  import type { FuzzStoryArgs } from "./storyFuzz.ts";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import FuzzStoryGallery from "./FuzzStoryGallery.svelte";
  import FuzzStoryReview from "./FuzzStoryReview.svelte";
  import { FUZZ_WIDTHS } from "./storyFuzz.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Fuzz",
    render: fuzz,
    tags: ["!test"],
    args: {
      view: "gallery",
      seed: 0,
      count: 12,
      width: 400,
      mode: "chaos",
      theme: "light",
      page: 1,
      live: true,
    },
    argTypes: {
      view: { control: false, table: { disable: true } },
      seed: { control: { type: "number", min: 0, step: 1 } },
      count: { control: { type: "number", min: 1, max: 200, step: 1 } },
      width: { control: "select", options: FUZZ_WIDTHS },
      mode: { control: "inline-radio", options: ["realistic", "chaos", "both"] },
      theme: { control: "inline-radio", options: ["light", "dark"] },
      page: { control: { type: "number", min: 1, step: 1 } },
      live: { control: "boolean" },
    },
    parameters: { layout: "fullscreen" },
  });

  const LIGHT = { darkMode: { current: "light" } };
  const DARK = { darkMode: { current: "dark" } };
</script>

{#snippet fuzz(args: FuzzStoryArgs, context: { readonly id: string })}
  {#if args.view === "review"}
    <FuzzStoryReview
      storyId={context.id}
      seed={args.seed}
      page={args.page}
      mode={args.mode}
      theme={args.theme}
    />
  {:else}
    <FuzzStoryGallery
      seed={args.seed}
      count={args.count}
      width={args.width}
      mode={args.mode}
      theme={args.theme}
      live={args.live}
    />
  {/if}
{/snippet}

<Story name="Gallery" />

<Story name="Review" args={{ view: "review", mode: "both" }} />

<Story name="Realistic 320, light" args={{ mode: "realistic", width: 320 }} parameters={LIGHT} />
<Story name="Realistic 400, light" args={{ mode: "realistic", width: 400 }} parameters={LIGHT} />
<Story name="Realistic 560, light" args={{ mode: "realistic", width: 560 }} parameters={LIGHT} />
<Story name="Realistic 720, light" args={{ mode: "realistic", width: 720 }} parameters={LIGHT} />
<Story
  name="Realistic 320, dark"
  args={{ mode: "realistic", width: 320, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Realistic 400, dark"
  args={{ mode: "realistic", width: 400, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Realistic 560, dark"
  args={{ mode: "realistic", width: 560, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Realistic 720, dark"
  args={{ mode: "realistic", width: 720, theme: "dark" }}
  parameters={DARK}
/>
<Story name="Chaos 320, light" args={{ mode: "chaos", width: 320 }} parameters={LIGHT} />
<Story name="Chaos 400, light" args={{ mode: "chaos", width: 400 }} parameters={LIGHT} />
<Story name="Chaos 560, light" args={{ mode: "chaos", width: 560 }} parameters={LIGHT} />
<Story name="Chaos 720, light" args={{ mode: "chaos", width: 720 }} parameters={LIGHT} />
<Story
  name="Chaos 320, dark"
  args={{ mode: "chaos", width: 320, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Chaos 400, dark"
  args={{ mode: "chaos", width: 400, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Chaos 560, dark"
  args={{ mode: "chaos", width: 560, theme: "dark" }}
  parameters={DARK}
/>
<Story
  name="Chaos 720, dark"
  args={{ mode: "chaos", width: 720, theme: "dark" }}
  parameters={DARK}
/>
