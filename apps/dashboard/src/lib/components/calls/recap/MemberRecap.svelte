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
  import { watch } from "runed";
  import { toast } from "svelte-sonner";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { type CallNoun, provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import { provideCallChatConversation } from "$lib/components/calls/panel/callChatSurface.svelte";
  import { createMemberCallApi } from "$lib/components/calls/room/callApi";
  import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { handOverQuoteNode } from "$lib/components/teams/postView/quoteHandoff";
  import { useZero, type ZeroVirtualListController } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import MemberRecapChat from "./MemberRecapChat.svelte";
  import MemberRecapDocument from "./MemberRecapDocument.svelte";
  import MemberRecapTranscript from "./MemberRecapTranscript.svelte";
  import { useMemberRecapData } from "./memberRecapData.svelte";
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
  import { recapChatMessage } from "./recapRows";
  import { useRecapDecision } from "./useRecapDecision.svelte";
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

  const callNoun = (): CallNoun => "meeting";

  provideCallNoun(callNoun);

  const z = useZero();
  const appShell = useAppShellContext();
  const data = useMemberRecapData(() => ({ teamSlug, postId, callId }));

  let retrying = $state(false);
  let transcriptList =
    $state.raw<ZeroVirtualListController<CallRecapSegmentRow, SegmentStartRow>>();
  let chatList = $state.raw<ZeroVirtualListController<CallRecapChatMessageRow, MessageStartRow>>();
  let copyRoot = $state<HTMLDivElement>();
  let activePinnedTranscriptVersion = $derived(pinnedTranscriptVersion);

  const circleHref = $derived(resolve(`/circles/${teamSlug}`));
  const conversationHref = $derived(resolve(`/circles/${teamSlug}/conversation/${postId}`));
  const historicalTranscript = $derived(
    activePinnedTranscriptVersion !== undefined &&
      activePinnedTranscriptVersion !== data.transcriptVersion,
  );
  const timelineOriginMs = $derived(data.record?.timelineOriginMs ?? null);
  const clipCall = $derived<RecapClipCall | null>(
    data.ended && data.recap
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
          title: data.recap.title.trim() || m.calls_recap_call_title_fallback({ noun: callNoun() }),
          timelineOriginMs,
        }
      : null,
  );

  const clipOptions = (): RecapCopyOptions => ({
    call: clipCall,
    segments: transcriptList?.loadedRows ?? [],
    speakers: data.speakers,
    message: (id) => {
      const row = chatList?.loadedRows.find((loaded) => loaded.id === id);

      return row && data.speakers.has(row.participantId)
        ? recapChatMessage(row, data.people)
        : undefined;
    },
  });

  const followUp = useRecapFollowUp({
    callId: () => callId,
    enabled: () => data.counterpart !== null,
  });
  const recapDecision = useRecapDecision(() => ({
    callId,
    post: data.post,
    endedAt: data.record?.endedAt ?? null,
    conversationHref,
  }));

  const circleConnection = useCircleConnection(() => data.record?.teamId ?? undefined);
  const writable = $derived(circleConnection.writable);
  provideCircleWritable(() => writable);

  provideCallChatConversation(() =>
    data.record && data.record.teamId !== null
      ? {
          callId,
          postId,
          teamId: data.record.teamId,
          teamSlug,
          title: data.recap?.title ?? m.calls_recap_call_title_fallback({ noun: callNoun() }),
          onQuoted: writable ? () => void goto(conversationHref) : undefined,
        }
      : undefined,
  );

  watch(
    () => data.record?.teamId,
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
    if (data.recap) titleStore.title = m.calls_recap_page_title({ title: data.recap.title });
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

  const copyLink = async (text: string) => {
    try {
      await copyTextToClipboard(text);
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
    activePinnedTranscriptVersion = data.transcriptVersion;
    replaceSegmentParam(seq, data.transcriptVersion);
  };

  const draftFollowUp = (call: RecapCall, name: string) => {
    const guests = followUpGuests({
      participants: data.record?.participants ?? [],
      invites: data.record?.invites ?? [],
    });

    void followUp.request(followUpMessage({ call, counterpart: name, guests }));
  };
</script>

{#if data.recap && data.record && data.ready}
  {@const recap = data.recap}
  {@const record = data.record}
  {@const counterpart = data.counterpart}

  {#snippet transcriptPane(pane: RecapPaneProps)}
    {#if data.ended}
      <MemberRecapTranscript
        bind:controller={transcriptList}
        {callId}
        teamId={record.teamId}
        transcriptVersion={activePinnedTranscriptVersion ?? data.transcriptVersion}
        people={data.people}
        gaps={data.gaps}
        {pane}
        voiceNames={data.voiceNames}
      />
    {/if}
  {/snippet}

  {#snippet chatPane(pane: RecapPaneProps)}
    {#if data.ended}
      <MemberRecapChat
        bind:controller={chatList}
        {callId}
        teamId={record.teamId}
        people={data.people}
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
      call={{ ...recap, probableRefs: data.probableRefs }}
      {callId}
      {postId}
      teamId={record.teamId}
      summaryAt={record.summaryAt}
      transcriptVersion={data.transcriptVersion}
      circle={`${recap.circle.emoji} ${recap.circle.name}`.trim()}
      markKept={writable
        ? (memoryId) => createMemberCallApi({ callId }).markPromiseKept(memoryId)
        : undefined}
      decision={data.ended ? recapDecision.row : null}
      voices={data.voices}
      ondecide={writable ? (mode) => void recapDecision.decide(mode) : undefined}
      {initialPane}
      {focusSeq}
      {focusMessageId}
      {focusItem}
      view={summaryView}
      citeTimes={data.citeTimes}
      pageScroller={appShell.mainContent}
      {retrying}
      onRetrySummary={writable ? () => void retry() : undefined}
      onCite={citeSummarySegment}
      onPaneChange={changePane}
      onPanelOpen={panelOpened}
      onViewChange={changeView}
      transcriptPane={data.deleted ? undefined : transcriptPane}
      chatPane={data.deleted ? undefined : chatPane}
    >
      {#snippet breadcrumbs()}
        <RecapBreadcrumbs
          circle={{ label: `${recap.circle.emoji} ${recap.circle.name}`, href: circleHref }}
          conversation={{ label: data.conversationTitle, href: conversationHref }}
          call={recapCrumb(recap.startedAt, callNoun())}
        />
      {/snippet}

      {#snippet actions(panel: RecapPanelControls)}
        {#if data.ended && recap.summary !== null && (writable || record.recapShareToken !== null)}
          <RecapShare
            {callId}
            shareToken={record.recapShareToken ?? null}
            onCopy={copyTextToClipboard}
          />
        {/if}
        <RecapMenu
          canCopyMarkdown={recap.summary !== null}
          onCopyMarkdown={() =>
            copyRecapMarkdown({ ...recap, probableRefs: data.probableRefs }, {
              zero: z.current,
              callId,
              teamId: record.teamId,
              transcriptVersion: data.transcriptVersion,
              people: data.people,
            })}
          onCopyLink={() => void copyLink(shareableRecapUrl())}
          onPanel={data.deleted ? undefined : panel.open}
          followUp={writable && counterpart !== null && followUp.enabled
            ? {
                pending: followUp.pending,
                onSelect: () =>
                  draftFollowUp({ ...recap, probableRefs: data.probableRefs }, counterpart),
              }
            : undefined}
          onDelete={data.recapDelete.canDelete ? () => (data.recapDelete.open = true) : undefined}
        />
      {/snippet}
    </MemberRecapDocument>
  </div>

  <RecapDeleteDialog
    bind:open={data.recapDelete.open}
    pending={data.recapDelete.pending}
    onConfirm={data.recapDelete.confirm}
  />

  {#if data.ended && !data.deleted}
    <RecapSelectionToolbar
      root={copyRoot}
      {clipOptions}
      {historicalTranscript}
      onReply={writable ? replyWithQuote : undefined}
    />
  {/if}
{:else if data.missing}
  <div class="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-6 text-center">
    <p class="text-sm text-muted-foreground">{m.calls_recap_missing()}</p>
    <a href={conversationHref} class={buttonVariants({ variant: "outline", size: "sm" })}>
      {m.calls_recap_back_to_conversation()}
    </a>
  </div>
{/if}
