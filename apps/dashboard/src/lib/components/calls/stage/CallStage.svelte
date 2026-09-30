<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    CallCatchUpLine,
    CallContextTabArgs,
    CallEcho,
    CallEchoKind,
    CallLiveItem,
    CallMeta,
    CallPanelTab,
    CallRoomView,
    CallViewerKind,
    DoItStart,
  } from "$lib/components/calls/types";
  import type { RecordOpenVia, RecordTarget } from "./live";
  import type { CallPopOutMode } from "./pip";
  import { m } from "@reintersect/copy/messages";
  import { Drawer, IsPhone } from "@reintersect/ui";
  import { createHotkey } from "@tanstack/svelte-hotkeys";
  import CallPanel from "$lib/components/calls/panel/CallPanel.svelte";
  import { STAGE_PAGE_SIZE } from "$lib/components/calls/room/stageLayout";
  import { provideTileNotes } from "$lib/components/calls/stage/live/tileNotes.svelte";
  import AudioUnblockNotice from "./AudioUnblockNotice.svelte";
  import CallPanelSplit from "./CallPanelSplit.svelte";
  import CapWarningNotice from "./CapWarningNotice.svelte";
  import ConnectionNotice from "./ConnectionNotice.svelte";
  import ControlBar from "./ControlBar.svelte";
  import EndCallDialog from "./EndCallDialog.svelte";
  import { endControl } from "./endControl";
  import {
    provideOnTheRecord,
    StageCaptions,
    StageLive,
    useRecordKey,
    useRewindHold,
  } from "./live";
  import OffRecordNotice from "./OffRecordNotice.svelte";
  import { OffRecordToggle } from "./offRecordToggle.svelte";
  import { useCallPictureInPicture } from "./pip";
  import RemoteAudio from "./RemoteAudio.svelte";
  import StageGrid from "./StageGrid.svelte";
  import StageSpotlight from "./StageSpotlight.svelte";
  import StatusStrip from "./StatusStrip.svelte";
  import { provideStageAway } from "./stageAway";
  import { seenInContext, stageContextArgs, unseenInContext } from "./stageContext";

  type CallShortcut = "mic" | "camera" | "screenShare" | "panel";

  interface Props {
    room: CallRoomView;
    meta: CallMeta;
    viewer: CallViewerKind;
    teamId?: string | null;
    canEnd: boolean;
    panelOpen?: boolean;
    panelTab?: CallPanelTab;
    onLeave: (reason: "button") => void;
    onEnd: () => unknown;
    onRejoin: () => void;
    contextTab?: Snippet<[CallContextTabArgs]>;
    liveEnabled?: boolean;
    onShortcut?: (name: CallShortcut) => void;
    onRewindOpened?: () => void;
    onEchoOpened?: (kind: CallEchoKind) => void;
    onNudgeRequested?: () => void;
    onCatchUpShown?: (lineCount: number) => void;
    onCatchUpOpened?: (kind: CallCatchUpLine["kind"]) => void;
    record?: RecordTarget;
    onRecordOpened?: (via: RecordOpenVia) => void;
    doIt?: (echo: CallEcho) => Promise<DoItStart>;
    doItItem?: (item: CallLiveItem) => Promise<DoItStart>;
    doItBlocked?: boolean;
    onPoppedOut?: (mode: CallPopOutMode) => void;
    onCaptionsToggled?: (on: boolean) => void;
  }

  let {
    room,
    meta,
    viewer,
    teamId = null,
    canEnd,
    panelOpen = $bindable(false),
    panelTab = $bindable("chat"),
    onLeave,
    onEnd,
    onRejoin,
    contextTab,
    liveEnabled = false,
    onShortcut,
    onRewindOpened,
    onEchoOpened,
    onNudgeRequested,
    onCatchUpShown,
    onCatchUpOpened,
    record,
    onRecordOpened,
    doIt,
    doItItem,
    doItBlocked = false,
    onPoppedOut,
    onCaptionsToggled,
  }: Props = $props();

  const isPhone = new IsPhone();
  const rewind = useRewindHold({
    enabled: () => liveEnabled && room.listener !== null,
    onOpen: () => onRewindOpened?.(),
  });

  let page = $state(0);
  let endDialogOpen = $state(false);
  let ending = $state(false);
  let seenInTab = $state.raw<ReadonlySet<string>>(new Set());
  let stepOutOpen = $state(false);

  const live = $derived(room.phase === "connected" || room.phase === "reconnecting");
  const rejoining = $derived(room.phase === "connecting" && room.joinedAtMs !== null);
  const end = $derived(
    endControl({ participants: room.participants, viewer, canEnd, live, pending: ending }),
  );
  const contextShown = $derived(panelOpen && panelTab === "context");
  const unseen = $derived(contextShown ? 0 : unseenInContext(room, seenInTab));
  const canStepOut = $derived(live && liveEnabled && viewer === "member");
  const paged = $derived(!room.screenShare && room.participants.length > STAGE_PAGE_SIZE);
  const managesRecord = $derived(canEnd && (room.listener !== null || room.offRecord !== null));
  const selfName = $derived(room.participants.find(({ isLocal }) => isLocal)?.name ?? null);

  const captions = new StageCaptions({
    room: () => room,
    enabled: () => live && liveEnabled,
    onToggled: (on) => onCaptionsToggled?.(on),
  });
  const offRecord = new OffRecordToggle(() => room);

  const onTheRecord = provideOnTheRecord({
    enabled: () => canStepOut,
    transcript: () => room.transcript,
    target: () => record ?? null,
    dropInChat: (body) => room.sendChat(body),
    onOpened: (via) => onRecordOpened?.(via),
  });

  useRecordKey(onTheRecord);
  provideTileNotes(() => room);
  useCallPictureInPicture({
    room: () => room,
    title: () => m.calls_stage_member_page_title({ title: meta.conversationTitle }),
    enabled: () => live && viewer === "member",
    onLeave: () => onLeave("button"),
    onPoppedOut: (mode) => onPoppedOut?.(mode),
  });

  const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta"]);

  provideStageAway({
    get away() {
      return room.away;
    },
    comeBack: () => room.comeBack(),
  });

  const comeBackOnInteraction = (event: Event) => {
    if (room.away === null) return;
    if (event instanceof KeyboardEvent && MODIFIER_KEYS.has(event.key)) return;

    room.comeBack();
  };

  $effect(() => {
    if (contextShown) seenInTab = seenInContext(room);
  });

  const endCall = async () => {
    ending = true;

    try {
      await onEnd();
    } finally {
      ending = false;
    }

    if (!live) endDialogOpen = false;
  };

  const requestEnd = () => {
    if (end.alone) void endCall();
    else endDialogOpen = true;
  };

  const togglePanel = () => {
    panelOpen = !panelOpen;
  };

  const openPeople = () => {
    panelTab = "people";
    panelOpen = true;
  };

  const openContext = () => {
    panelTab = "context";
    panelOpen = true;
  };

  const startDoIt = async (echo: CallEcho) => {
    const outcome = (await doIt?.(echo)) ?? "failed";

    if (outcome === "started" && contextTab) openContext();

    return outcome;
  };

  const contextDoIt = $derived({ doIt: doIt ? startDoIt : undefined, doItBlocked, doItItem });

  const shortcut = (name: CallShortcut, action: () => unknown) => () => {
    void action();
    onShortcut?.(name);
  };

  createHotkey(
    "Mod+D",
    shortcut("mic", () => room.toggleMic()),
    () => ({ enabled: live }),
  );
  createHotkey(
    "Mod+E",
    shortcut("camera", () => room.toggleCamera()),
    () => ({ enabled: live }),
  );
  createHotkey(
    "Mod+Shift+S",
    shortcut("screenShare", () => room.toggleScreenShare()),
    () => ({
      enabled: live && room.capabilities.screenShare,
    }),
  );
  createHotkey("Mod+Shift+K", shortcut("panel", togglePanel));
  createHotkey("Mod+Shift+X", shortcut("panel", openContext), () => ({
    enabled: viewer === "member" && contextTab !== undefined,
  }));
  createHotkey(
    "Mod+Shift+O",
    () => (stepOutOpen = true),
    () => ({ enabled: canStepOut }),
  );
  createHotkey(
    "Escape",
    () => (panelOpen = false),
    () => ({ enabled: panelOpen && !onTheRecord.open }),
  );
</script>

{#snippet liveContextTab(args: CallContextTabArgs)}
  {@render contextTab?.(stageContextArgs({ args, room, live: contextDoIt }))}
{/snippet}

{#snippet panel(onClose?: () => void)}
  <CallPanel
    bind:tab={panelTab}
    {viewer}
    {teamId}
    {room}
    contextTab={contextTab ? liveContextTab : undefined}
    unseenEchoes={unseen}
    {onClose}
  />
{/snippet}

{#snippet stage(layoutSlack = 0)}
  <div class="relative flex size-full min-h-0 flex-col gap-3 p-3 max-md:p-2">
    <StatusStrip
      {meta}
      joinedAtMs={room.joinedAtMs}
      holdAttachment={isPhone.current ? rewind.attachment : undefined}
      class="shrink-0"
    />

    <div class="relative min-h-0 flex-1">
      {#if room.screenShare}
        <StageSpotlight
          participants={room.participants}
          screenShare={room.screenShare}
          pinnedIdentity={room.pinnedIdentity}
          localIdentity={room.local.identity}
          onPin={(identity) => room.pin(identity)}
        />
      {:else}
        <StageGrid
          bind:page
          {layoutSlack}
          participants={room.participants}
          pinnedIdentity={room.pinnedIdentity}
          localIdentity={room.local.identity}
          onPin={(identity) => room.pin(identity)}
        />
      {/if}

      <StageLive
        {room}
        enabled={liveEnabled}
        rewindOpen={rewind.held}
        onEchoOpened={(kind) => onEchoOpened?.(kind)}
        {onNudgeRequested}
        {onCatchUpShown}
        {onCatchUpOpened}
        ondoit={doIt ? startDoIt : undefined}
        {doItBlocked}
        record={onTheRecord}
        pager={paged}
        captions={captions.shown}
      >
        {#snippet notices()}
          {#if live && room.offRecord}
            <OffRecordNotice
              offRecord={room.offRecord}
              {selfName}
              pending={offRecord.pending}
              onResume={managesRecord ? () => void offRecord.toggle() : undefined}
            />
          {/if}

          <ConnectionNotice
            phase={room.phase}
            reason={room.disconnectReason}
            {rejoining}
            {onRejoin}
            onLeave={() => onLeave("button")}
          />

          {#if live && !room.canPlaybackAudio}
            <AudioUnblockNotice onStartAudio={() => void room.startAudio()} />
          {/if}

          {#if live && room.systemNotice}
            <CapWarningNotice
              minutes={room.systemNotice.minutes}
              onDismiss={() => room.dismissSystemNotice()}
            />
          {/if}
        {/snippet}
      </StageLive>
    </div>

    <div class="flex shrink-0 justify-center">
      <ControlBar
        local={room.local}
        devices={room.devices}
        capabilities={room.capabilities}
        {end}
        {viewer}
        {panelOpen}
        phone={isPhone.current}
        onToggleMic={() => void room.toggleMic()}
        onToggleCamera={() => void room.toggleCamera()}
        onToggleScreenShare={() => void room.toggleScreenShare()}
        onTogglePanel={togglePanel}
        onOpenPeople={openPeople}
        onSwitchDevice={(kind, deviceId) => void room.switchDevice(kind, deviceId)}
        onNoiseFilter={(on) => void room.setNoiseFilter(on)}
        onLeave={() => onLeave("button")}
        onEnd={requestEnd}
        bind:stepOutOpen
        onStepOut={canStepOut ? (untilMs) => room.stepOut(untilMs) : undefined}
        {captions}
        offRecord={managesRecord ? offRecord : undefined}
      />
    </div>

    <RemoteAudio participants={room.participants} />
  </div>
{/snippet}

<svelte:document
  onpointerdowncapture={comeBackOnInteraction}
  onkeydowncapture={comeBackOnInteraction}
/>

<div class="relative flex h-full min-h-0 w-full bg-background text-foreground">
  {#if isPhone.current}
    {@render stage()}

    <Drawer.Root bind:open={panelOpen}>
      <Drawer.Content class="h-[85dvh] max-h-[85dvh]">
        <Drawer.Title class="sr-only">{m.calls_stage_panel_chat_and_people()}</Drawer.Title>
        {@render panel()}
      </Drawer.Content>
    </Drawer.Root>
  {:else}
    <CallPanelSplit bind:open={panelOpen} {stage} {panel} />
  {/if}
</div>

<EndCallDialog
  bind:open={() => endDialogOpen && live, (open) => (endDialogOpen = open)}
  pending={ending}
  onConfirm={() => void endCall()}
/>
