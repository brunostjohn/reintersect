<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiLabel from "./BlockUiLabel.svelte";
  import PrimitiveStoryFrame from "./PrimitiveStoryFrame.svelte";
  import { BLOCK_UI_TYPE } from "./visual.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Primitives/Label",
    component: BlockUiLabel,
  });

  const TITLE =
    "Migrate every billing webhook consumer to the signed v2 envelope before the legacy endpoint is switched off at the end of the quarter";

  const DESCRIPTION =
    "The export worker restarted 214 times while the queue drained. The rollback finished at 11:30, and the incident review is booked for Thursday afternoon with billing, payments and the platform team. Customers on the EU cluster saw delayed invoices for most of the morning.";

  const BORDERLINE =
    "The export worker restarted while the queue drained, and the rollback finished at 11:30 after billing confirmed the totals.";
</script>

{#snippet labels()}
  <BlockUiLabel labelRole="title" text="Quarterly access review" class={BLOCK_UI_TYPE.blockTitle} />
  <BlockUiLabel labelRole="title" text={TITLE} class={BLOCK_UI_TYPE.blockTitle} />
  <BlockUiLabel labelRole="meta" text={TITLE} class={BLOCK_UI_TYPE.meta} />
  <BlockUiLabel labelRole="description" text={DESCRIPTION} as="p" class={BLOCK_UI_TYPE.meta} />
  <BlockUiLabel labelRole="description" text={BORDERLINE} as="p" class={BLOCK_UI_TYPE.meta} />
  <BlockUiLabel
    labelRole="description"
    text="A short description never shows a toggle."
    as="p"
    class={BLOCK_UI_TYPE.meta}
  />
  <BlockUiLabel
    labelRole="body"
    maxLines={1}
    text={DESCRIPTION}
    as="p"
    class={BLOCK_UI_TYPE.body}
  />
{/snippet}

<Story name="Fits and clamps">
  {#snippet template()}
    <PrimitiveStoryFrame>{@render labels()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="Fits and clamps, dark">
  {#snippet template()}
    <PrimitiveStoryFrame theme="dark">{@render labels()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="Fits and clamps, 320px">
  {#snippet template()}
    <PrimitiveStoryFrame width="narrow">{@render labels()}</PrimitiveStoryFrame>
  {/snippet}
</Story>

<Story name="Right to left">
  {#snippet template()}
    <PrimitiveStoryFrame dir="rtl" width="narrow">
      <BlockUiLabel
        labelRole="title"
        text="העברת כל צרכני ה־webhook של החיוב למעטפה החתומה לפני סוף הרבעון"
        class={BLOCK_UI_TYPE.blockTitle}
      />
    </PrimitiveStoryFrame>
  {/snippet}
</Story>
