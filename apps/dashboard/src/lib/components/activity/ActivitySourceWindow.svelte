<script lang="ts">
  import type { ActivitySourceOrigin } from "./activitySource";
  import { CallSummarySchema } from "@reintersect/calls";
  import { m } from "@reintersect/copy/messages";
  import { queries } from "@reintersect/zero";
  import { Option, Schema } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import CallSummaryPreview from "$lib/components/calls/block/CallSummaryPreview.svelte";
  import { streamRows } from "$lib/components/circleChat/rows";
  import { dmChatRows } from "$lib/components/dms/chatRows";
  import { useZeroQuery } from "$lib/components/zero";
  import ActivitySource from "./ActivitySource.svelte";
  import ActivitySourceMessages from "./ActivitySourceMessages.svelte";
  import {
    chatMessageAnchor,
    chatSourcePage,
    dmCallAnchor,
    dmMessageAnchor,
    dmSourcePage,
  } from "./activityPaneQueries";
  import { sourceMessagesOfRows } from "./activitySource";

  interface Props {
    origin: ActivitySourceOrigin | null;
    teamSlug: string | null;
    label: string;
    missing?: "empty" | "unavailable";
  }

  const { origin, teamSlug, label, missing = "unavailable" }: Props = $props();

  const decodeSummary = Schema.decodeUnknownOption(CallSummarySchema);

  const auth = useAuthContext();

  const dm = $derived(origin?.kind === "dm" ? origin : null);
  const dmCall = $derived(origin?.kind === "dmCall" ? origin : null);
  const chat = $derived(origin?.kind === "circleChat" ? origin : null);
  const call = $derived(origin?.kind === "call" ? origin : null);

  const dmMessageQuery = useZeroQuery(() =>
    dm ? dmMessageAnchor(dm.personId, dm.messageId) : undefined,
  );
  const dmCallQuery = useZeroQuery(() =>
    dmCall ? dmCallAnchor(dmCall.personId, dmCall.callId) : undefined,
  );
  const dmAnchorQuery = $derived(dmCall ? dmCallQuery : dmMessageQuery);
  const dmPerson = $derived(dm?.personId ?? dmCall?.personId ?? null);
  const dmAnchor = $derived(dmAnchorQuery.current);
  const dmCursor = $derived(dmAnchor ? { id: dmAnchor.id, createdAt: dmAnchor.createdAt } : null);
  const dmBeforeQuery = useZeroQuery(() =>
    dmPerson && dmCursor ? dmSourcePage(dmPerson, "backward", dmCursor) : undefined,
  );
  const dmAfterQuery = useZeroQuery(() =>
    dmPerson && dmCursor ? dmSourcePage(dmPerson, "forward", dmCursor) : undefined,
  );

  const chatAnchorQuery = useZeroQuery(() =>
    chat ? chatMessageAnchor(chat.teamId, chat.messageId) : undefined,
  );
  const chatAnchor = $derived(chatAnchorQuery.current);
  const chatBeforeQuery = useZeroQuery(() =>
    chat && chatAnchor ? chatSourcePage(chat.teamId, "backward", chatAnchor.id) : undefined,
  );
  const chatAfterQuery = useZeroQuery(() =>
    chat && chatAnchor ? chatSourcePage(chat.teamId, "forward", chatAnchor.id) : undefined,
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

    return origin === null ? "empty" : missing;
  });
  const note = $derived.by(() => {
    if (anchorQuery.error !== undefined) return m.activity_source_failed();

    return call && callQuery.current
      ? m.activity_source_no_recap()
      : m.activity_source_unavailable();
  });
</script>

<ActivitySource
  {label}
  {state}
  {note}
  onretry={anchorQuery.error === undefined ? undefined : anchorQuery.refetch}
>
  {#if messages.length > 0}
    <ActivitySourceMessages {messages} {highlightId} />
  {:else if summary}
    <div data-cta-call-summary="">
      <CallSummaryPreview {summary} />
    </div>
  {/if}
</ActivitySource>
