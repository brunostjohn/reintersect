<script lang="ts">
  import type { CallSummaryTarget } from "@reintersect/effect/schema/externalReferences";
  import type {
    RecapPane,
    RecapPanelControls,
    RecapPanelOpen,
    RecapPaneProps,
    RecapSummaryView,
  } from "@reintersect/recap-svelte";
  import type { RecapClipCall, RecapCopyOptions } from "@reintersect/recap-svelte/clipboard";
  import type { CallRecapChatMessageRow, CallRecapSegmentRow } from "@reintersect/zero";
  import type { MessageStartRow, SegmentStartRow } from "$lib/components/calls/recap/types";
  import { m } from "@reintersect/copy/messages";
  import { recapCopy } from "@reintersect/recap-svelte/clipboard";
  import { Breadcrumb, buttonVariants, copyTextToClipboard } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Array } from "effect";
  import { toast } from "svelte-sonner";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { dmCallRecapHref } from "$lib/components/calls/callPaths";
  import MemberRecapChat from "$lib/components/calls/recap/MemberRecapChat.svelte";
  import MemberRecapDocument from "$lib/components/calls/recap/MemberRecapDocument.svelte";
  import MemberRecapTranscript from "$lib/components/calls/recap/MemberRecapTranscript.svelte";
  import RecapDeleteDialog from "$lib/components/calls/recap/RecapDeleteDialog.svelte";
  import RecapMenu from "$lib/components/calls/recap/RecapMenu.svelte";
  import RecapSelectionToolbar from "$lib/components/calls/recap/RecapSelectionToolbar.svelte";
  import { recapClipsClipboardPayload } from "$lib/components/calls/recap/recapClipboard";
  import { recapCrumb } from "$lib/components/calls/recap/recapCrumb";
  import { copyRecapMarkdown } from "$lib/components/calls/recap/recapExport";
  import {
    replacePaneParam,
    replaceSegmentParam,
    replaceViewParam,
    shareableRecapUrl,
  } from "$lib/components/calls/recap/recapLinks";
  import { memberRecapCall } from "$lib/components/calls/recap/recapModel";
  import { quotableSpeakers } from "$lib/components/calls/recap/recapQuote";
  import {
    recapChatMessage,
    recapOffRecordGaps,
    recapTranscriptVersion,
    summaryCiteSeqs,
  } from "$lib/components/calls/recap/recapRows";
  import { useRecapDelete } from "$lib/components/calls/recap/useRecapDelete.svelte";
  import { createMemberCallApi } from "$lib/components/calls/room/callApi";
  import { useZero, useZeroQuery, type ZeroVirtualListController } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import { dmCallPartner, isPairCall, otherPairMemberId } from "./dmCallPartner";

  interface Props {
    partnerMemberId: string;
    callId: string;
    initialPane: RecapPane;
    focusSeq: number | undefined;
    focusMessageId: string | undefined;
    focusItem: CallSummaryTarget | undefined;
    pinnedTranscriptVersion?: number;
    summaryView: RecapSummaryView;
  }

  const {
    partnerMemberId,
    callId,
    initialPane,
    focusSeq,
    focusMessageId,
    focusItem,
    pinnedTranscriptVersion,
    summaryView,
  }: Props = $props();

  const z = useZero();
  const appShell = useAppShellContext();

  const callQuery = useZeroQuery(() => queries.calls.byId({ callId }));

  let retrying = $state(false);
  let transcriptList =
    $state.raw<ZeroVirtualListController<CallRecapSegmentRow, SegmentStartRow>>();
  let chatList = $state.raw<ZeroVirtualListController<CallRecapChatMessageRow, MessageStartRow>>();
  let copyRoot = $state<HTMLDivElement>();
  let activePinnedTranscriptVersion = $derived(pinnedTranscriptVersion);

  const record = $derived(
    callQuery.current && isPairCall(callQuery.current, partnerMemberId) ? callQuery.current : null,
  );
  const partnerId = $derived(
    (record && otherPairMemberId(record, z.context?.memberId)) ?? partnerMemberId,
  );
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const partner = $derived(
    personQuery.current ? dmCallPartner(partnerId, personQuery.current.user) : null,
  );
  const ended = $derived(record?.status === "ended");
  const recapDelete = useRecapDelete(() => ({
    teamSlug: null,
    memberId: z.context?.memberId,
    call: record,
  }));
  const title = $derived(partner ? m.calls_dm_title({ name: partner.name }) : "");
  const recap = $derived(
    record && partner
      ? memberRecapCall({
          call: record,
          conversationTitle: title,
          circle: { emoji: "", name: "" },
          memberId: z.context?.memberId,
          deletedBy: recapDelete.deletedBy,
        })
      : undefined,
  );
  const deleted = $derived(recap?.status === "deleted");
  const missing = $derived(personQuery.notFound || (callQuery.complete && record === null));
  const chatHref = $derived(resolve(`/people/${partnerId}`));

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
          teamId: null,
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
  const clipCall = $derived<RecapClipCall | null>(
    ended && recap
      ? {
          source: {
            _tag: "app",
            url: new URL(dmCallRecapHref({ partnerMemberId: partnerId, callId }), DASHBOARD_URL)
              .href,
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

  useTitle((titleStore) => {
    if (title) titleStore.title = title;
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
</script>

{#if recap && record && partner}
  {#snippet transcriptPane(pane: RecapPaneProps)}
    {#if ended}
      <MemberRecapTranscript
        bind:controller={transcriptList}
        {callId}
        teamId={null}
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
        teamId={null}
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
      teamId={null}
      summaryAt={record.summaryAt}
      {transcriptVersion}
      circle=""
      {initialPane}
      {focusSeq}
      {focusMessageId}
      {focusItem}
      view={summaryView}
      {citeTimes}
      pageScroller={appShell?.mainContent ?? null}
      {retrying}
      onRetrySummary={() => void retry()}
      onCite={citeSummarySegment}
      onPaneChange={changePane}
      onPanelOpen={panelOpened}
      onViewChange={changeView}
      transcriptPane={deleted ? undefined : transcriptPane}
      chatPane={deleted ? undefined : chatPane}
    >
      {#snippet breadcrumbs()}
        <Breadcrumb.Root class="overflow-hidden">
          <Breadcrumb.List class="flex-nowrap overflow-hidden lg:min-h-10 lg:items-center">
            <Breadcrumb.Item class="min-w-0 shrink">
              <Breadcrumb.Link href={chatHref} class="block min-w-0 truncate">
                {partner.name}
              </Breadcrumb.Link>
            </Breadcrumb.Item>
            <Breadcrumb.Separator class="shrink-0" />
            <Breadcrumb.Item class="min-w-0 max-w-[50%] shrink-0">
              <Breadcrumb.Page class="block min-w-0 truncate">
                {recapCrumb(recap.startedAt)}
              </Breadcrumb.Page>
            </Breadcrumb.Item>
          </Breadcrumb.List>
        </Breadcrumb.Root>
      {/snippet}

      {#snippet actions(panel: RecapPanelControls)}
        <RecapMenu
          canCopyMarkdown={recap.summary !== null}
          onCopyMarkdown={() =>
            copyRecapMarkdown(recap, {
              zero: z.current,
              callId,
              teamId: null,
              transcriptVersion,
              people: recapPeople,
            })}
          onCopyLink={() => void copy(shareableRecapUrl(), m.common_status_link_copied())}
          onPanel={deleted ? undefined : panel.open}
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
    <RecapSelectionToolbar root={copyRoot} {clipOptions} {historicalTranscript} />
  {/if}
{:else if missing}
  <div class="flex min-h-[60dvh] flex-col items-center justify-center gap-3 p-6 text-center">
    <p class="text-sm text-muted-foreground">{m.calls_dm_recap_missing()}</p>
    <a
      href={resolve(`/people/${partnerMemberId}`)}
      class={buttonVariants({ variant: "outline", size: "sm" })}
    >
      {m.calls_dm_back_to_chat()}
    </a>
  </div>
{/if}
