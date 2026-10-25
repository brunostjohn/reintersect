<script module lang="ts">
  export type StagedSource =
    | { readonly kind: "circle"; readonly teamId: string; readonly postId?: string }
    | { readonly kind: "direct"; readonly personId: string };
</script>

<script lang="ts">
  import type { ChatNeighbour } from "./chatGrouping";
  import type { StagedRowHeights } from "./stagedRowHeights.svelte";
  import type { PlacedStagedRow } from "./stagedRows";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { untrack } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useStagedUploader } from "$lib/components/chatSurface/staged/stagedUploader.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useChatInteraction } from "./chatInteraction.svelte";
  import StagedMessageRow from "./StagedMessageRow.svelte";
  import { circleStagedRow, directStagedRow, placeStagedRows } from "./stagedRows";

  interface Props {
    source: StagedSource;
    latest: ChatNeighbour;
    heights: StagedRowHeights;
    shown: boolean;
    listed: (messageId: string) => boolean;
    now?: number;
  }

  const { source, latest, heights, shown, listed, now }: Props = $props();

  const auth = useAuthContext();
  const interaction = useChatInteraction();
  const uploader = useStagedUploader();
  const remembered = new SvelteMap<string, PlacedStagedRow>();

  const circleQuery = useZeroQuery(() => {
    if (source.kind !== "circle") return undefined;

    return source.postId === undefined
      ? queries.circleChat.stagedMessages({ teamId: source.teamId })
      : queries.circleChat.stagedMessages({ teamId: source.teamId, postId: source.postId });
  });
  const directQuery = useZeroQuery(() =>
    source.kind === "direct"
      ? queries.people.stagedMessages({ personId: source.personId })
      : undefined,
  );

  const context = $derived({ viewerId: auth.memberId, teamSlug: interaction.teamSlug });
  const rows = $derived(
    source.kind === "direct"
      ? Array.map(directQuery.current ?? [], (message) => directStagedRow(message, auth.memberId))
      : Array.map(
          Array.filter(circleQuery.current ?? [], ({ repliesToId }) => repliesToId === null),
          (message) => circleStagedRow(message, context),
        ),
  );
  const placed = $derived(placeStagedRows(rows, latest));
  const visible = $derived([
    ...Array.filter(
      [...remembered.values()],
      ({ row: { messageId } }) =>
        uploader.isHandingOff(messageId) &&
        !listed(messageId) &&
        !placed.some(({ row }) => row.messageId === messageId),
    ),
    ...placed,
  ]);
  const states = $derived(
    uploader.rowStates(
      Array.map(visible, ({ row: { messageId }, uploads }) => ({ messageId, uploads })),
    ),
  );

  $effect.pre(() => {
    const current = placed;
    const handingOff = Array.filter([...untrack(() => remembered.keys())], (messageId) =>
      uploader.isHandingOff(messageId),
    );

    untrack(() => {
      for (const staged of current) remembered.set(staged.row.messageId, staged);
      for (const messageId of [...remembered.keys()]) {
        const kept =
          handingOff.includes(messageId) || current.some(({ row }) => row.messageId === messageId);

        if (!kept) remembered.delete(messageId);
      }
    });
  });

  const ondelete = (messageId: string) => uploader.discard({ messageId, kind: source.kind });
</script>

{#if shown}
  {#each visible as staged (staged.row.messageId)}
    {@const messageId = staged.row.messageId}

    <div {@attach heights.measure(messageId)}>
      <StagedMessageRow
        row={staged.row}
        uploads={staged.uploads}
        grouped={staged.grouped}
        day={staged.day}
        {now}
        status={states.get(messageId) ?? "uploading"}
        uploadOf={(localId) => uploader.attachmentFor(messageId, localId)}
        ondelete={() => ondelete(messageId)}
        onretry={() => uploader.retry(messageId)}
      />
    </div>
  {/each}
{/if}
