<script module lang="ts">
  const AROUND = 2;
</script>

<script lang="ts">
  import type { ActivityPromiseOrigin } from "./activityPromise";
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
    origin: ActivityPromiseOrigin | null;
    teamSlug: string | null;
    href: string | null;
    hrefLabel: string;
  }

  const { origin, teamSlug, href, hrefLabel }: Props = $props();

  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

  const auth = useAuthContext();

  const dm = $derived(origin?.kind === "dm" ? origin : null);
  const chat = $derived(origin?.kind === "circleChat" ? origin : null);
  const call = $derived(origin?.kind === "call" ? origin : null);

  const dmAnchorQuery = useZeroQuery(() =>
    dm ? queries.people.oneSingularMessage({ id: dm.messageId, personId: dm.personId }) : undefined,
  );
  const dmAnchor = $derived(dmAnchorQuery.current);
  const dmCursor = $derived(dmAnchor ? { id: dmAnchor.id, createdAt: dmAnchor.createdAt } : null);
  const dmBeforeQuery = useZeroQuery(() =>
    dm && dmCursor
      ? getDmMessagesPageQuery({
          personId: dm.personId,
          dir: "backward",
          limit: AROUND,
          start: dmCursor,
        })
      : undefined,
  );
  const dmAfterQuery = useZeroQuery(() =>
    dm && dmCursor
      ? getDmMessagesPageQuery({
          personId: dm.personId,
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
    if (dm && dmAnchor) {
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
  const anchorQuery = $derived.by(() => {
    if (dm) return dmAnchorQuery;

    return chat ? chatAnchorQuery : callQuery;
  });
  const state = $derived.by(() => {
    if (origin === null) return "empty";
    if (messages.length > 0 || summary) return "ready";
    if (anchorQuery.error !== undefined) return "unavailable";

    return anchorQuery.complete ? "unavailable" : "loading";
  });
</script>

<ActivitySource
  {state}
  note={origin === null ? m.activity_source_unlinked() : m.activity_source_deleted()}
  {href}
  {hrefLabel}
>
  {#if messages.length > 0}
    <ActivitySourceMessages {messages} highlightId={dm?.messageId ?? chat?.messageId ?? null} />
  {:else if summary}
    <div class="rounded-lg border border-border/60 px-3 py-2.5" data-cta-call-summary="">
      <CallSummaryPreview {summary} />
    </div>
  {/if}
</ActivitySource>
