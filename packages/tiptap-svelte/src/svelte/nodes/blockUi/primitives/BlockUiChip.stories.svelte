<script module lang="ts">
  import type { ChipGlyph, ToneRole } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiChip from "./BlockUiChip.svelte";
  import PrimitiveStoryFrame from "./PrimitiveStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Primitives/Chip",
    component: BlockUiChip,
  });

  interface ToneSample {
    readonly tone: ToneRole;
    readonly label: string;
    readonly glyph: ChipGlyph;
    readonly spoken: string;
  }

  const TONES: ReadonlyArray<ToneSample> = [
    { tone: "neutral", label: "Draft", glyph: { kind: "none" }, spoken: "Draft" },
    { tone: "info", label: "Beta", glyph: { kind: "tone", glyph: "info" }, spoken: "Beta, Note" },
    {
      tone: "success",
      label: "Passing",
      glyph: { kind: "tone", glyph: "circle-check" },
      spoken: "Passing, Success",
    },
    {
      tone: "warning",
      label: "Flaky",
      glyph: { kind: "tone", glyph: "triangle-alert" },
      spoken: "Flaky, Warning",
    },
    {
      tone: "danger",
      label: "Broken",
      glyph: { kind: "tone", glyph: "octagon-alert" },
      spoken: "Broken, Important",
    },
  ];

  const LONGEST = "Quarterly revenue reconciliation";

  const RTL: ReadonlyArray<ToneSample> = [
    { tone: "neutral", label: "טיוטה", glyph: { kind: "none" }, spoken: "טיוטה" },
    {
      tone: "success",
      label: "تم النشر بنجاح",
      glyph: { kind: "tone", glyph: "circle-check" },
      spoken: "تم النشر بنجاح",
    },
  ];
</script>

{#snippet tones(samples: ReadonlyArray<ToneSample>)}
  <p class="m-0">
    {#each samples as sample (sample.label)}
      <BlockUiChip {...sample} dataType="uiBadge" />
    {/each}
  </p>
{/snippet}

{#snippet everything()}
  {@render tones(TONES)}
  <p class="m-0">
    <BlockUiChip
      tone="neutral"
      label="bug"
      glyph={{ kind: "swatch", color: "#d73a4a" }}
      dataType="uiBadge"
    />
    <BlockUiChip
      tone="neutral"
      label="Billing"
      glyph={{ kind: "icon", name: "credit-card" }}
      dataType="uiBadge"
    />
    <BlockUiChip
      tone="neutral"
      label="Grace Hopper"
      glyph={{ kind: "none" }}
      href="#person"
      dataType="uiPerson"
    />
  </p>
  <p class="m-0">
    Deploy to production is
    <BlockUiChip
      tone="warning"
      label="Needs review"
      glyph={{ kind: "tone", glyph: "triangle-alert" }}
      spoken="Needs review, Warning"
      dataType="uiBadge"
    />
    and the canary is
    <BlockUiChip
      tone="success"
      label="Healthy"
      glyph={{ kind: "tone", glyph: "circle-check" }}
      spoken="Healthy, Success"
      dataType="uiBadge"
    />
    right now.
  </p>
{/snippet}

<Story name="All tones">
  {#snippet template()}
    <PrimitiveStoryFrame>{@render everything()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="All tones, dark">
  {#snippet template()}
    <PrimitiveStoryFrame theme="dark">{@render everything()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="All tones, 320px">
  {#snippet template()}
    <PrimitiveStoryFrame width="narrow">{@render everything()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="32 graphemes, 320px" exportName="MaxLabelNarrow">
  {#snippet template()}
    <PrimitiveStoryFrame width="narrow">
      <p class="m-0">
        <BlockUiChip
          tone="danger"
          label={LONGEST}
          glyph={{ kind: "tone", glyph: "octagon-alert" }}
          spoken={`${LONGEST}, Important`}
          dataType="uiBadge"
        />
        <BlockUiChip tone="neutral" label={LONGEST} glyph={{ kind: "none" }} dataType="uiBadge" />
        <BlockUiChip
          tone="info"
          label={LONGEST}
          glyph={{ kind: "tone", glyph: "info" }}
          spoken={`${LONGEST}, Note`}
          dataType="uiBadge"
        />
      </p>
    </PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="32 graphemes, 320px, dark" exportName="MaxLabelNarrowDark">
  {#snippet template()}
    <PrimitiveStoryFrame width="narrow" theme="dark">
      <p class="m-0">
        <BlockUiChip
          tone="warning"
          label={LONGEST}
          glyph={{ kind: "tone", glyph: "triangle-alert" }}
          spoken={`${LONGEST}, Warning`}
          dataType="uiBadge"
        />
      </p>
    </PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="Right to left">
  {#snippet template()}
    <PrimitiveStoryFrame dir="rtl">{@render tones(RTL)}</PrimitiveStoryFrame>
  {/snippet}
</Story>
