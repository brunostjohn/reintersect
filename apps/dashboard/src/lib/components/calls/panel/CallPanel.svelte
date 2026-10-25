<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallRoomView } from "$lib/components/calls/room/types";
  import type {
    CallContextTabArgs,
    CallPanelTab,
    CallViewerKind,
  } from "$lib/components/calls/types";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, Tabs } from "@reintersect/ui";
  import CallChat from "./CallChat.svelte";
  import PeopleTab from "./PeopleTab.svelte";

  interface Props {
    tab?: CallPanelTab;
    viewer: CallViewerKind;
    room: CallRoomView;
    teamId?: string | null;
    contextTab?: Snippet<[CallContextTabArgs]>;
    unseenEchoes?: number;
    onClose?: () => void;
    class?: string;
  }

  let {
    tab = $bindable("chat"),
    viewer,
    room,
    teamId = null,
    contextTab,
    unseenEchoes = 0,
    onClose,
    class: className,
  }: Props = $props();

  const TRIGGER =
    "h-7 shrink-0 gap-1.5 px-1.5 text-[12px] focus-visible:ring-inset focus-visible:ring-offset-0 data-[state=active]:bg-background data-[state=active]:shadow-none @[376px]:px-2.5 @[376px]:text-[13px]";

  const hasContext = $derived(viewer === "member" && contextTab !== undefined);
  const activeTab = $derived(tab === "context" && !hasContext ? "chat" : tab);
  const chatDisabled = $derived(room.phase !== "connected");
  const presentMemberIds = $derived([
    ...new Set(
      room.participants.flatMap((participant) =>
        participant.kind === "member" && participant.memberId !== null
          ? [participant.memberId]
          : [],
      ),
    ),
  ]);
  const contextArgs = $derived<CallContextTabArgs>({
    memberIds: presentMemberIds,
    echoes: room.echoes,
    nudge: room.nudge,
    agenda: room.agenda,
    doIts: room.doIts,
  });

  const selectTab = (value: string) => {
    if (value === "chat" || value === "context" || value === "people") tab = value;
  };
</script>

<Tabs.Root
  value={activeTab}
  onValueChange={selectTab}
  class={cn("flex h-full min-h-0 flex-col @container", className)}
>
  <div
    data-desktop-titlebar-controls
    class="grid h-12 shrink-0 grid-cols-[minmax(1.75rem,1fr)_auto_minmax(1.75rem,1fr)] items-center gap-2 border-b border-border/70 px-3"
  >
    <Tabs.List
      class="col-start-2 h-8 min-w-0 justify-start gap-0.5 overflow-x-auto rounded-lg bg-muted/60 p-0.5 [scrollbar-width:none]"
    >
      <Tabs.Trigger value="chat" class={TRIGGER}>{m.calls_panel_tab_chat()}</Tabs.Trigger>

      {#if hasContext}
        <Tabs.Trigger value="context" class={TRIGGER}>
          {m.calls_panel_tab_context()}
          {#if unseenEchoes > 0}
            <span class="hidden text-[11px] text-muted-foreground tabular-nums @[376px]:inline"
              >{unseenEchoes}
              <span class="sr-only">{` ${m.calls_panel_tab_context_unseen()}`}</span></span
            >
          {/if}
        </Tabs.Trigger>
      {/if}

      <Tabs.Trigger value="people" class={TRIGGER}>
        {m.common_labels_people()}
        <span class="hidden text-[11px] text-muted-foreground tabular-nums @[376px]:inline"
          >{room.participants.length}</span
        >
      </Tabs.Trigger>
    </Tabs.List>

    {#if onClose}
      <Button
        variant="ghost"
        size="icon"
        aria-label={m.calls_panel_close()}
        class="col-start-3 size-7 justify-self-end rounded-md text-muted-foreground"
        onclick={onClose}
      >
        <X />
      </Button>
    {/if}
  </div>

  <Tabs.Content value="chat" class="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
    <CallChat
      messages={room.chat}
      {viewer}
      selfIdentity={room.local.identity}
      {teamId}
      disabled={chatDisabled}
      onSend={(body) => void room.sendChat(body)}
      onRetry={(id) => void room.retryChat(id)}
      onReact={(messageId, emoji) => void room.reactChat(messageId, emoji)}
      systemLines={viewer === "member" ? room.doIts : []}
    />
  </Tabs.Content>

  {#if hasContext && contextTab}
    <Tabs.Content
      value="context"
      class="mt-0 min-h-0 flex-1 overflow-y-auto data-[state=inactive]:hidden"
    >
      {#if activeTab === "context"}
        {@render contextTab(contextArgs)}
      {/if}
    </Tabs.Content>
  {/if}

  <Tabs.Content value="people" class="mt-0 min-h-0 flex-1 overflow-y-auto">
    <PeopleTab
      participants={room.participants}
      pinnedIdentity={room.pinnedIdentity}
      presenterIdentity={room.screenShare?.identity ?? null}
      onPin={(identity) => room.pin(identity)}
      {viewer}
    />
  </Tabs.Content>
</Tabs.Root>
