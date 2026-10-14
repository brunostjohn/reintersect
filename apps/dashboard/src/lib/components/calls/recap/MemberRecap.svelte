<script lang="ts">
  import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
  import type {
    RecapCall,
    RecapPane,
    RecapPanelControls,
    RecapPanelOpen,
    RecapPaneProps,
    RecapSummaryView,
  } from "@reintersect/recap-svelte";
  import type { RecapClipCall, RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
  import type { CallRecapChatMessageRow, CallRecapSegmentRow } from "@reintersect/zero";
  import type { JSONContent } from "@tiptap/core";
  import type { CallSummaryOpenSource } from "./recapLinks";
  import type { MessageStartRow, SegmentStartRow } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { getCallRecapPermalink } from "@reintersect/effect/schema";
  import { recapCopy } from "@reintersect/recap-svelte/clipboard";
  import { buttonVariants, copyTextToClipboard } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { watch } from "runed";
  import { untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { plainPostTitle } from "$lib/components/calls/callRecord";
  import { provideCallChatConversation } from "$lib/components/calls/panel/callChatSurface.svelte";
  import { createMemberCallApi } from "$lib/components/calls/room/callApi";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { handOverQuoteNode } from "$lib/components/teams/postView/quoteHandoff";
  import { useZero, useZeroQuery, type ZeroVirtualListController } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import MemberRecapChat from "./MemberRecapChat.svelte";
  import MemberRecapDocument from "./MemberRecapDocument.svelte";
  import MemberRecapTranscript from "./MemberRecapTranscript.svelte";
  import RecapBreadcrumbs from "./RecapBreadcrumbs.svelte";
  import RecapDeleteDialog from "./RecapDeleteDialog.svelte";
  import RecapMenu from "./RecapMenu.svelte";
  import RecapSelectionToolbar from "./RecapSelectionToolbar.svelte";
  import RecapShare from "./RecapShare.svelte";
  import { recapClipsClipboardPayload } from "./recapClipboard";
  import { recapCrumb } from "./recapCrumb";
  import { copyRecapMarkdown } from "./recapExport";
  import { followUpGuests, followUpMessage } from "./recapFollowUp";
  import {
    replacePaneParam,
    replaceSegmentParam,
    replaceViewParam,
    shareableRecapUrl,
  } from "./recapLinks";
  import { memberRecapCall } from "./recapModel";
  import { quotableSpeakers } from "./recapQuote";
  import {
    recapChatMessage,
    recapOffRecordGaps,
    recapTranscriptVersion,
    summaryCiteSeqs,
  } from "./recapRows";
  import { useRecapDecision } from "./useRecapDecision.svelte";
  import { useRecapDelete } from "./useRecapDelete.svelte";
  import { useRecapFollowUp } from "./useRecapFollowUp.svelte";

  interface Props {
    teamSlug: string;
    postId: string;
    callId: string;
    source: CallSummaryOpenSource | undefined;
    initialPane: RecapPane;
    focusSeq: number | undefined;
    focusMessageId: string | undefined;
    focusItem: CallSummaryTarget | undefined;
    pinnedTranscriptVersion?: number;
    summaryView: RecapSummaryView;
  }

  const {
    teamSlug,
    postId,
    callId,
    source,
    initialPane,
    focusSeq,
    focusMessageId,
    focusItem,
    pinnedTranscriptVersion,
    summaryView,
  }: Props = $props();

  const z = useZero();
  const appShell = useAppShellContext();

  const postQuery = useZeroQuery(() => queries.posts.thisPost({ postId }));
  const callQuery = useZeroQuery(() => queries.calls.byId({ callId }));

  let retrying = $state(false);
  let transcriptList =
    $state.raw<ZeroVirtualListController<CallRecapSegmentRow, SegmentStartRow>>();
  let chatList = $state.raw<ZeroVirtualListController<CallRecapChatMessageRow, MessageStartRow>>();
  let copyRoot = $state<HTMLDivElement>();
  let activePinnedTranscriptVersion = $state(untrack(() => pinnedTranscriptVersion));

  $effect(() => {
    activePinnedTranscriptVersion = pinnedTranscriptVersion;
  });

  const post = $derived(postQuery.current ?? null);
  const record = $derived(callQuery.current?.postId === postId ? callQuery.current : null);
  const ended = $derived(record?.status === "ended");
  const recapDelete = useRecapDelete(() => ({
    teamSlug,
    memberId: z.context?.memberId,
    call: record,
  }));
  const conversationTitle = $derived(post ? plainPostTitle(post.title, post.aiGeneratedTitle) : "");
  const recap = $derived(
    record && post
      ? memberRecapCall({
          call: record,
          conversationTitle,
          circle: { emoji: post.team?.emoji ?? "", name: post.team?.name ?? "" },
          memberId: z.context?.memberId,
          deletedBy: recapDelete.deletedBy,
        })
      : undefined,
  );
  const deleted = $derived(recap?.status === "deleted");
  const missing = $derived(
    (postQuery.complete && post === null) || (callQuery.complete && record === null),
  );
  const circleHref = $derived(resolve(`/circles/${teamSlug}`));
  const conversationHref = $derived(resolve(`/circles/${teamSlug}/conversation/${postId}`));

  const transcriptVersion = $derived(record ? recapTranscriptVersion(record) : 0);
  const historicalTranscript = $derived(
    activePinnedTranscriptVersion !== undefined &&
      activePinnedTranscriptVersion !== transcriptVersion,
  );
  const citeSeqs = $derived(summaryCiteSeqs(recap?.summary ?? null));
  const citedQuery = useZeroQuery(() =>
    record && ended && citeSeqs.length > 0
      ? queries.callRecap.citedSegments({
          callId,
          teamId: record.teamId,
          transcriptVersion,
          seqs: citeSeqs,
        })
      : undefined,
  );
  const citeTimes = $derived(
    new Map(Array.map(citedQuery.current ?? [], ({ seq, startMs }) => [seq, startMs] as const)),
  );
  const recapPeople = $derived(
    new Map(Array.map(recap?.people ?? [], (person) => [person.id, person] as const)),
  );
  const people = $derived(quotableSpeakers(recap?.people ?? [], record?.participants ?? []));
  const timelineOriginMs = $derived(record?.timelineOriginMs ?? null);
  const gaps = $derived(record ? recapOffRecordGaps(record) : []);
  const counterpart = $derived(ended ? (recap?.summary?.counterpart?.name ?? null) : null);
  const clipCall = $derived<RecapClipCall | null>(
    ended && recap
      ? {
          source: {
            _tag: "app",
            url: getCallRecapPermalink({
              origin: DASHBOARD_URL,
              callId,
              postId,
              teamSlug,
              pane: activePinnedTranscriptVersion === undefined ? undefined : "transcript",
              transcriptVersion: activePinnedTranscriptVersion,
            }),
          },
          title: recap.title.trim() || m.calls_recap_call_title_fallback(),
          timelineOriginMs,
        }
      : null,
  );

  const clipOptions = (): RecapCopyOptions => ({
    call: clipCall,
    segments: transcriptList?.loadedRows ?? [],
    speakers: people,
    message: (id) => {
      const row = chatList?.loadedRows.find((loaded) => loaded.id === id);

      return row && people.has(row.participantId) ? recapChatMessage(row, recapPeople) : undefined;
    },
  });

  const followUp = useRecapFollowUp({
    callId: () => callId,
    enabled: () => counterpart !== null,
  });
  const recapDecision = useRecapDecision(() => ({
    callId,
    post,
    endedAt: record?.endedAt ?? null,
    conversationHref,
  }));

  const circleConnection = useCircleConnection(() => record?.teamId ?? undefined);
  const writable = $derived(circleConnection.writable);
  provideCircleWritable(() => writable);

  provideCallChatConversation(() =>
    record && record.teamId !== null
      ? {
          callId,
          postId,
          teamId: record.teamId,
          teamSlug,
          title: recap?.title ?? m.calls_recap_call_title_fallback(),
          onQuoted: writable ? () => void goto(conversationHref) : undefined,
        }
      : undefined,
  );

  watch(
    () => record?.teamId,
    (teamId, previousTeamId) => {
      if (
        teamId === undefined ||
        teamId === null ||
        previousTeamId !== undefined ||
        source === undefined
      )
        return;

      analytics.capture("call_summary_opened", {
        call_id: callId,
        post_id: postId,
        target_circle_id: teamId,
        source,
      });
    },
  );

  useTitle((titleStore) => {
    if (recap) titleStore.title = m.calls_recap_page_title({ title: recap.title });
  });

  const retry = async () => {
    retrying = true;

    try {
      await createMemberCallApi({ callId }).retryProcessing();
    } catch {
      toast.error(m.calls_recap_retry_failed());
    } finally {
      retrying = false;
    }
  };

  const replyWithQuote = (node: JSONContent) => {
    if (handOverQuoteNode({ postId, node })) void goto(conversationHref);
    else toast.error(m.calls_recap_quote_handoff_failed());
  };

  const copy = async (text: string, done: string) => {
    try {
      await copyTextToClipboard(text);
      toast.success(done);
    } catch {
      toast.error(m.calls_recap_copy_failed());
    }
  };

  const panelOpened = ({ view, via }: RecapPanelOpen) =>
    analytics.capture("call_recap_panel_opened", {
      call_id: callId,
      view,
      via,
      recap_surface: "member",
    });

  const changeView = (view: RecapSummaryView) => {
    replaceViewParam(view);

    if (view === "all") return;

    analytics.capture("call_recap_filtered", {
      call_id: callId,
      kind: view,
      recap_surface: "member",
    });
  };

  const changePane = (pane: RecapPane) => {
    if (pane !== "transcript") activePinnedTranscriptVersion = undefined;
    replacePaneParam(pane);
  };

  const citeSummarySegment = (seq: number) => {
    activePinnedTranscriptVersion = transcriptVersion;
    replaceSegmentParam(seq, transcriptVersion);
  };

  const draftFollowUp = (call: RecapCall, name: string) => {
    const guests = followUpGuests({
      participants: record?.participants ?? [],
      invites: record?.invites ?? [],
    });

    void followUp.request(followUpMessage({ call, counterpart: name, guests }));
  };
</script>

{#if recap && record}
  {#snippet transcriptPane(pane: RecapPaneProps)}
    {#if ended}
      <MemberRecapTranscript
        bind:controller={transcriptList}
        {callId}
        teamId={record.teamId}
        transcriptVersion={activePinnedTranscriptVersion ?? transcriptVersion}
        people={recapPeople}
        {gaps}
        {pane}
      />
    {/if}
  {/snippet}

  {#snippet chatPane(pane: RecapPaneProps)}
    {#if ended}
      <MemberRecapChat
        bind:controller={chatList}
        {callId}
        teamId={record.teamId}
        people={recapPeople}
        {pane}
      />
    {/if}
  {/snippet}

  <div
    bind:this={copyRoot}
    style:display="contents"
    {@attach recapCopy(clipOptions, ({ clips, call, text }) =>
      recapClipsClipboardPayload({ clips, call, text, historicalTranscript }))}
  >
    <MemberRecapDocument
      call={recap}
      {callId}
      teamId={record.teamId}
      summaryAt={record.summaryAt}
      {transcriptVersion}
      circle={`${recap.circle.emoji} ${recap.circle.name}`.trim()}
      markKept={writable
        ? (memoryId) => createMemberCallApi({ callId }).markPromiseKept(memoryId)
        : undefined}
      decision={ended ? recapDecision.row : null}
      ondecide={writable ? (mode) => void recapDecision.decide(mode) : undefined}
      {initialPane}
      {focusSeq}
      {focusMessageId}
      {focusItem}
      view={summaryView}
      {citeTimes}
      pageScroller={appShell.mainContent}
      {retrying}
      onRetrySummary={writable ? () => void retry() : undefined}
      onCite={citeSummarySegment}
      onPaneChange={changePane}
      onPanelOpen={panelOpened}
      onViewChange={changeView}
      transcriptPane={deleted ? undefined : transcriptPane}
      chatPane={deleted ? undefined : chatPane}
    >
      {#snippet breadcrumbs()}
        <RecapBreadcrumbs
          circle={{ label: `${recap.circle.emoji} ${recap.circle.name}`, href: circleHref }}
          conversation={{ label: conversationTitle, href: conversationHref }}
          call={recapCrumb(recap.startedAt)}
        />
      {/snippet}

      {#snippet actions(panel: RecapPanelControls)}
        {#if ended && recap.summary !== null && (writable || record.recapShareToken !== null)}
          <RecapShare
            {callId}
            shareToken={record.recapShareToken ?? null}
            onCopy={copyTextToClipboard}
          />
        {/if}
        <RecapMenu
          canCopyMarkdown={recap.summary !== null}
          onCopyMarkdown={() =>
            copyRecapMarkdown(recap, {
              zero: z.current,
              callId,
              teamId: record.teamId,
              transcriptVersion,
              people: recapPeople,
            })}
          onCopyLink={() => void copy(shareableRecapUrl(), m.common_status_link_copied())}
          onPanel={deleted ? undefined : panel.open}
          followUp={writable && counterpart !== null && followUp.enabled
            ? { pending: followUp.pending, onSelect: () => draftFollowUp(recap, counterpart) }
            : undefined}
          onDelete={recapDelete.canDelete ? () => (recapDelete.open = true) : undefined}
        />
      {/snippet}
    </MemberRecapDocument>
  </div>

  <RecapDeleteDialog
    bind:open={recapDelete.open}
    pending={recapDelete.pending}
    onConfirm={recapDelete.confirm}
  />

  {#if ended && !deleted}
    <RecapSelectionToolbar
      root={copyRoot}
      {clipOptions}
      {historicalTranscript}
      onReply={writable ? replyWithQuote : undefined}
    />
  {/if}
{:else if missing}
  <div class="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-6 text-center">
    <p class="text-sm text-muted-foreground">{m.calls_recap_missing()}</p>
    <a href={conversationHref} class={buttonVariants({ variant: "outline", size: "sm" })}>
      {m.calls_recap_back_to_conversation()}
    </a>
  </div>
{/if}
