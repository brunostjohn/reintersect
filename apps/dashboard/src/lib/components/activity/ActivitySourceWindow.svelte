<script module lang="ts">
  const AROUND = 2;
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ActivitySourceOrigin } from "./activitySource";
  import { CallSummarySchema } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { getCircleChatStreamPageQuery, getDmMessagesPageQuery, queries } from "@reintersect/zero";
  import { Option, Schema } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CallSummaryPreview from "$lib/components/calls/block/CallSummaryPreview.svelte";
  import { streamRows } from "$lib/components/circleChat/rows";
  import { dmChatRows } from "$lib/components/dms/chatRows";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
  import { sourceMessagesOfRows } from "./activitySource";

  interface Props {
    origin: ActivitySourceOrigin | null;
    teamSlug: string | null;
    note?: string;
    missing?: "empty" | "unavailable";
    extra?: Snippet;
    hasExtra?: boolean;
  }

  const {
    origin,
    teamSlug,
    note,
    missing = "unavailable",
    extra,
    hasExtra = false,
  }: Props = $props();

  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

  const auth = useAuthContext();

  const dm = $derived(origin?.kind === "dm" ? origin : null);
  const dmCall = $derived(origin?.kind === "dmCall" ? origin : null);
  const chat = $derived(origin?.kind === "circleChat" ? origin : null);
  const call = $derived(origin?.kind === "call" ? origin : null);

  const dmMessageQuery = useZeroQuery(() =>
    dm ? queries.people.oneSingularMessage({ id: dm.messageId, personId: dm.personId }) : undefined,
  );
  const dmCallQuery = useZeroQuery(() =>
    dmCall
      ? queries.people.callMessage({ callId: dmCall.callId, personId: dmCall.personId })
      : undefined,
  );
  const dmAnchorQuery = $derived(dmCall ? dmCallQuery : dmMessageQuery);
  const dmPerson = $derived(dm?.personId ?? dmCall?.personId ?? null);
  const dmAnchor = $derived(dmAnchorQuery.current);
  const dmCursor = $derived(dmAnchor ? { id: dmAnchor.id, createdAt: dmAnchor.createdAt } : null);
  const dmBeforeQuery = useZeroQuery(() =>
    dmPerson && dmCursor
      ? getDmMessagesPageQuery({
          personId: dmPerson,
          dir: "backward",
          limit: AROUND,
          start: dmCursor,
        })
      : undefined,
  );
  const dmAfterQuery = useZeroQuery(() =>
    dmPerson && dmCursor
      ? getDmMessagesPageQuery({
          personId: dmPerson,
          dir: "forward",
          limit: AROUND,
          start: dmCursor,
        })
      : undefined,
  );

  const chatAnchorQuery = useZeroQuery(() =>
    chat ? queries.circleChat.streamEntry({ teamId: chat.teamId, key: chat.messageId }) : undefined,
  );
  const chatAnchor = $derived(chatAnchorQuery.current);
  const chatBeforeQuery = useZeroQuery(() =>
    chat && chatAnchor
      ? getCircleChatStreamPageQuery({
          teamId: chat.teamId,
          dir: "backward",
          limit: AROUND,
          start: { id: chatAnchor.id },
        })
      : undefined,
  );
  const chatAfterQuery = useZeroQuery(() =>
    chat && chatAnchor
      ? getCircleChatStreamPageQuery({
          teamId: chat.teamId,
          dir: "forward",
          limit: AROUND,
          start: { id: chatAnchor.id },
        })
      : undefined,
  );

  const callQuery = useZeroQuery(() =>
    call ? queries.calls.byId({ callId: call.callId }) : undefined,
  );
  const summary = $derived(
    callQuery.current ? Option.getOrUndefined(decodeSummary(callQuery.current.summary)) : undefined,
  );

  const messages = $derived.by(() => {
    if (dmPerson && dmAnchor) {
      return sourceMessagesOfRows(
        dmChatRows([...(dmBeforeQuery.current ?? []), dmAnchor, ...(dmAfterQuery.current ?? [])], {
          viewerId: auth.memberId,
        }),
      );
    }
    if (chat && chatAnchor) {
      return sourceMessagesOfRows(
        streamRows(
          [
            ...[...(chatBeforeQuery.current ?? [])].reverse(),
            chatAnchor,
            ...(chatAfterQuery.current ?? []),
          ],
          { viewerId: auth.memberId, teamSlug: teamSlug ?? "" },
        ),
      );
    }

    return [];
  });
  const highlightId = $derived.by(() => {
    if (dm) return dm.messageId;
    if (dmCall) return dmCall.callId;

    return chat?.messageId ?? null;
  });
  const anchorQuery = $derived.by(() => {
    if (dmPerson) return dmAnchorQuery;

    return chat ? chatAnchorQuery : callQuery;
  });
  const state = $derived.by(() => {
    if (messages.length > 0 || summary) return "ready";
    if (origin !== null && anchorQuery.error === undefined && !anchorQuery.complete) {
      return "loading";
    }
    if (hasExtra) return "ready";

    return origin === null ? "empty" : missing;
  });
</script>

<ActivitySource
  {state}
  note={note ?? (origin === null ? m.activity_source_unlinked() : m.activity_source_deleted())}
>
  {#if messages.length > 0}
    <ActivitySourceMessages {messages} {highlightId} />
  {:else if summary}
    <div class="rounded-lg border border-border/60 px-3 py-2.5" data-cta-call-summary="">
      <CallSummaryPreview {summary} />
    </div>
  {/if}
  {@render extra?.()}
</ActivitySource>
