<script module lang="ts">
  const EDGE_EPSILON_PX = 1;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { ChatComposerAttachments } from "./chatComposerAttachments.svelte";
  import { m } from "@reintersect/copy/messages";
  import { flip } from "svelte/animate";
  import {
    attachmentArrive,
    attachmentLeave,
  } from "$lib/components/agents/composer/attachmentMotion.svelte";
  import { layoutMove, reveal } from "$lib/components/agents/queue/queueMotion.svelte";
  import ChatAttachmentTile from "./ChatAttachmentTile.svelte";
  import { openThenFade } from "./composerMotion";

  interface Props {
    attachments: ChatComposerAttachments;
    dropActive?: boolean;
  }

  const { attachments, dropActive = false }: Props = $props();

  let overflowStart = $state(false);
  let overflowEnd = $state(false);

  const edgeFades: Attachment<HTMLElement> = (node) => {
    const measure = () => {
      overflowStart = node.scrollLeft > EDGE_EPSILON_PX;
      overflowEnd = node.scrollLeft + node.clientWidth < node.scrollWidth - EDGE_EPSILON_PX;
    };
    const scrollSideways = (event: WheelEvent) => {
      const vertical = Math.abs(event.deltaY) > Math.abs(event.deltaX);
      const room = event.deltaY > 0 ? overflowEnd : overflowStart;
      if (!(vertical && room)) return;

      event.preventDefault();
      node.scrollBy({ left: event.deltaY });
    };
    const resize = new ResizeObserver(measure);
    const observeTiles = () => {
      resize.disconnect();
      resize.observe(node);

      for (const tile of node.children) resize.observe(tile);

      measure();
    };
    const mutations = new MutationObserver(observeTiles);

    observeTiles();
    mutations.observe(node, { childList: true });
    node.addEventListener("scroll", measure, { passive: true });
    node.addEventListener("wheel", scrollSideways, { passive: false });

    return () => {
      resize.disconnect();
      mutations.disconnect();
      node.removeEventListener("scroll", measure);
      node.removeEventListener("wheel", scrollSideways);
    };
  };
</script>

{#if attachments.items.length > 0 || dropActive}
  <div in:openThenFade out:openThenFade>
    {#if attachments.items.length > 0}
      <ul
        class="attachment-rail flex snap-x gap-2 overflow-x-auto overscroll-x-contain rounded-t-[19px] scroll-px-8 pt-2.5 pr-2.5 pb-1.5 pl-2.5 [@media(pointer:coarse)]:snap-mandatory"
        aria-label={m.circle_chat_composer_rail_label()}
        data-overflow-start={overflowStart ? "" : undefined}
        data-overflow-end={overflowEnd ? "" : undefined}
        {@attach edgeFades}
      >
        {#each attachments.items as attachment, index (attachment.localId)}
          <li
            class="group relative shrink-0 snap-start"
            animate:flip={layoutMove()}
            in:attachmentArrive={{ index }}
            out:attachmentLeave
          >
            <ChatAttachmentTile
              {attachment}
              onremove={() => attachments.remove(attachment.localId)}
              onretry={() => attachments.retry(attachment.localId)}
            />
          </li>
        {/each}
      </ul>
    {/if}

    {#if dropActive}
      <p class="px-3.5 pt-2.5 text-xs text-muted-foreground" transition:reveal>
        {m.circle_chat_composer_drop_to_attach()}
      </p>
    {/if}
  </div>
{/if}

<style>
  .attachment-rail {
    scrollbar-width: none;
    mask-image: linear-gradient(
      to right,
      transparent,
      #000 var(--rail-fade-start),
      #000 calc(100% - var(--rail-fade-end)),
      transparent
    );
    transition:
      --rail-fade-start 200ms cubic-bezier(0.23, 1, 0.32, 1),
      --rail-fade-end 200ms cubic-bezier(0.23, 1, 0.32, 1);
  }

  .attachment-rail::-webkit-scrollbar {
    display: none;
  }

  .attachment-rail[data-overflow-start] {
    --rail-fade-start: 2rem;
  }

  .attachment-rail[data-overflow-end] {
    --rail-fade-end: 2rem;
  }

  @media (prefers-reduced-motion: reduce) {
    .attachment-rail {
      transition: none;
    }
  }
</style>
