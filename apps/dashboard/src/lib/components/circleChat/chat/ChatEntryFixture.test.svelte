<script lang="ts">
  import type { ChatRow } from "$lib/components/circleChat/types";
  import type { ChatNeighbour, ConversationMark } from "./chatGrouping";
  import { continuesChatGroup } from "./chatGrouping";

  interface Props {
    row: ChatRow | null;
    previous: ChatNeighbour;
    mark: ConversationMark;
    firstUnread?: boolean;
  }

  const { row, previous, mark, firstUnread = false }: Props = $props();
</script>

{#if row?.kind === "message"}
  {@const grouped = continuesChatGroup({ row, previous, mark: "none", firstUnread })}
  {@const tag = mark === "none" ? null : row.conversation}

  <article
    data-testid={row.messageId}
    data-grouped={grouped ? "yes" : "no"}
    data-edited={row.editedAt === null ? "no" : "yes"}
    data-reactions={row.reactions.length}
    data-previous={previous?.kind === "message" ? previous.plainText : ""}
  >
    <p data-part="text">{row.plainText}</p>

    {#if tag !== null}
      <span
        data-part="tag"
        data-placement={grouped ? "line" : "header"}
        data-phase={tag.status.phase}
      >
        {tag.title}
      </span>
    {/if}
  </article>
{/if}
