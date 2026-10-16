<script lang="ts">
  import type { FuzzedBlock } from "@reintersect/tiptap/isomorphic/blockUi/fixtures";
  import { untrack } from "svelte";
  import IntegrationBlockNode from "#svelte/nodes/integrationBlock/IntegrationBlockNode.svelte";
  import { tiptapContentClass } from "#svelte/tiptapContentClass.ts";
  import { provideFuzzIntegrationHost } from "./storyFuzzHost.ts";

  interface Props {
    block: FuzzedBlock;
    width: number;
  }

  const { block, width }: Props = $props();

  const blockId = untrack(() => `fuzz_${block.mode}_${block.seed}_w${width}`);

  provideFuzzIntegrationHost({ block: untrack(() => block), blockId });

  const attrs = $derived({
    blockId,
    appId: "app_fuzz",
    blockType: "fuzz",
    title: `fuzz ${block.mode} ${block.seed}`,
    summary: block.document.attrs.summary,
  });
</script>

<section
  data-fuzz-seed={block.seed}
  data-fuzz-mode={block.mode}
  data-fuzz-profile={block.profile}
  data-fuzz-width={width}
  class="flex min-w-0 shrink-0 flex-col gap-1.5"
  style:width="{width}px"
>
  <p class="m-0 font-mono text-[11px] leading-4 text-muted-foreground">
    {block.mode}
    · {block.seed} · {block.profile} · {width}px
  </p>
  <div class={tiptapContentClass({ readOnly: true })}>
    <IntegrationBlockNode {attrs} />
  </div>
</section>
