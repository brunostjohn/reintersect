<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import AppMark from "#svelte/nodes/blockUi/frame/appMark/AppMark.svelte";
  import { useBlockUiFrame } from "#svelte/nodes/blockUi/frame/host.ts";
  import BlockUiLabel from "#svelte/nodes/blockUi/primitives/BlockUiLabel.svelte";
  import LabelControlScope from "#svelte/nodes/blockUi/primitives/LabelControlScope.svelte";
  import {
    BLOCK_UI_FOCUS_RING_CLASS,
    BLOCK_UI_TYPE,
  } from "#svelte/nodes/blockUi/primitives/visual.ts";

  const frame = useBlockUiFrame();

  const attribution = $derived(frame.attribution);
  const label = $derived.by(() => {
    if (!attribution) return m.integration_blocks_frame_attribution_unknown();
    if (attribution.workspace) {
      return m.integration_blocks_frame_attribution_workspace({
        app: attribution.name,
        workspace: attribution.workspace,
      });
    }

    return m.integration_blocks_frame_attribution({ app: attribution.name });
  });
</script>

{#snippet mark()}
  <span class="flex h-[18px] shrink-0 items-center">
    <AppMark src={attribution?.iconUrl} srcset={attribution?.iconSrcset} size="label" />
  </span>
{/snippet}

{#snippet devChip()}
  {#if frame.fromDevInstall}
    <span
      class="mt-px shrink-0 rounded-full bg-foreground/[0.07] px-1.5 text-[11px] font-medium leading-4 text-tone-neutral"
      title={m.integration_blocks_frame_dev_install()}
      data-block-dev-install
    >
      <span aria-hidden="true">{m.integration_blocks_frame_dev_chip()}</span>
      <span class="sr-only">{m.integration_blocks_frame_dev_install()}</span>
    </span>
  {/if}
{/snippet}

{#if attribution?.href}
  <a
    href={attribution.href}
    class={[
      "-mx-1 flex w-fit min-w-0 max-w-full items-start gap-1.5 rounded-md px-1 no-underline transition-colors hover:text-foreground",
      BLOCK_UI_TYPE.meta,
      BLOCK_UI_FOCUS_RING_CLASS,
    ]}
    data-block-attribution
  >
    {@render mark()}
    <LabelControlScope><BlockUiLabel labelRole="meta" text={label} /></LabelControlScope>
    {@render devChip()}
  </a>
{:else}
  <div class={["flex min-w-0 items-start gap-1.5", BLOCK_UI_TYPE.meta]} data-block-attribution>
    {@render mark()}
    <BlockUiLabel labelRole="meta" text={label} />
    {@render devChip()}
  </div>
{/if}
