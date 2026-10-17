<script module lang="ts">
  import { Duration, Option, Schema } from "effect";
  import { DM_STORY_NOW } from "$lib/components/dms/dmStoryFixtures";

  export type DmTopbarStoryPerson = "loading" | "error" | "ready";

  export type DmTopbarStoryConversation = "none" | "read" | "unread" | "muted" | "mutedUntil";

  export type DmTopbarStoryPanel = "off" | "closed" | "open";

  export type DmTopbarStoryStatus = "none" | "custom" | "emojiOnly" | "inCall";

  const MUTED_AT = DM_STORY_NOW - Duration.toMillis(Duration.days(2));
  const OPENED_AT = Date.now();
  const UNMUTED = { notificationsMutedAt: null, notificationsMutedUntil: null };
  const PickedMuteSchema = Schema.Struct({
    preset: Schema.optional(Schema.String),
    until: Schema.optional(Schema.Number),
  });

  const CONVERSATIONS = {
    none: undefined,
    read: { unreadCount: 0, markedUnreadAt: null, ...UNMUTED },
    unread: { unreadCount: 3, markedUnreadAt: null, ...UNMUTED },
    muted: {
      unreadCount: 3,
      markedUnreadAt: null,
      notificationsMutedAt: MUTED_AT,
      notificationsMutedUntil: null,
    },
    mutedUntil: {
      unreadCount: 0,
      markedUnreadAt: null,
      notificationsMutedAt: OPENED_AT - Duration.toMillis(Duration.hours(1)),
      notificationsMutedUntil: OPENED_AT + Duration.toMillis(Duration.hours(50)),
    },
  } satisfies Record<DmTopbarStoryConversation, unknown>;

  const NO_STATUS = {
    customStatusEmoji: null,
    customStatusText: null,
    customStatusUntil: null,
    inCallSince: null,
  };

  const CUSTOM_STATUS = {
    ...NO_STATUS,
    customStatusEmoji: "🌴",
    customStatusText: "Back Monday, ping Fabia for anything urgent",
    customStatusUntil: Date.now() + Duration.toMillis(Duration.days(3)),
  };

  const STATUSES = {
    none: NO_STATUS,
    custom: CUSTOM_STATUS,
    emojiOnly: {
      ...NO_STATUS,
      customStatusEmoji: "🎧",
      customStatusUntil: Date.now() + Duration.toMillis(Duration.hours(2)),
    },
    inCall: { ...CUSTOM_STATUS, inCallSince: DM_STORY_NOW },
  } satisfies Record<DmTopbarStoryStatus, unknown>;
</script>

<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { DmContextStoryWaiting } from "$lib/components/dms/context/dmContextStoryFixtures";
  import type { DmContextToggleState } from "$lib/components/dms/context/types";
  import { IsTabletOrBelow } from "@reintersect/ui";
  import { untrack } from "svelte";
  import PanelToggleButton from "$lib/components/agents/panel/PanelToggleButton.svelte";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { dmContextViewFor } from "$lib/components/dms/context/dmContextStoryFixtures";
  import { DM_STORY_PARTNER, DM_STORY_VIEWER } from "$lib/components/dms/dmStoryFixtures";
  import { formatWhen } from "$lib/components/time/whenTime";
  import { setPresenceContext } from "$lib/presence";
  import { presenceFixture } from "$lib/story/turnStateFixtures";
  import DmTopbar from "./DmTopbar.svelte";

  interface Props {
    person?: DmTopbarStoryPerson;
    conversation?: DmTopbarStoryConversation;
    waitingOn?: DmContextStoryWaiting;
    subtitle?: string | null;
    panel?: DmTopbarStoryPanel;
    status?: DmTopbarStoryStatus;
    theme?: StoryTheme;
  }

  const {
    person = "ready",
    conversation = "read",
    waitingOn = "viewer",
    subtitle = null,
    panel = "closed",
    status = "none",
    theme,
  }: Props = $props();

  setPresenceContext({ isOnline: () => true, presenceOf: () => "online" });

  const isTabletOrBelow = new IsTabletOrBelow();

  let open = $state(untrack(() => panel === "open"));
  let picked = $state<string | null>(null);

  const context = $derived(dmContextViewFor({ state: "populated", waitingOn }));
  const panelToggle = $derived<DmContextToggleState | undefined>(
    panel === "off"
      ? undefined
      : {
          get open() {
            return open;
          },
          toggle: () => {
            open = !open;
          },
        },
  );

  const describePick = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "message.unmute") return Option.some("Unmuted");
    if (mutatorName !== "message.mute") return Option.none();

    return Option.map(Schema.decodeUnknownOption(PickedMuteSchema)(args), ({ preset, until }) =>
      until === undefined
        ? `Preset: ${preset ?? "indefinite"}`
        : `Typed: ${formatWhen(until, Date.now())}`,
    );
  };

  const recordPick = (mutation: StoryZeroMutation) => {
    picked = Option.getOrElse(describePick(mutation), () => picked);

    return Promise.resolve();
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "people.conversation") {
      return { current: CONVERSATIONS[conversation], details: COMPLETE };
    }
    if (queryName !== "people.person") return context(queryName, args);
    if (person === "loading") return { current: undefined, details: UNKNOWN };
    if (person === "error") return { current: undefined, details: ERRORED };

    return {
      current: {
        ...DM_STORY_PARTNER,
        subtitle,
        ...presenceFixture({ id: DM_STORY_PARTNER.id, ...STATUSES[status] }),
      },
      details: COMPLETE,
    };
  };
</script>

<ChatStoryProvider {viewFor} mutate={recordPick} memberId={DM_STORY_VIEWER.id} {theme} width="main">
  <div
    class="relative overflow-hidden rounded-lg border border-border/70 bg-background max-md:rounded-none max-md:border-x-0 [&>header]:border-b-0"
    data-dm-topbar-story={person}
  >
    {#if isTabletOrBelow.current}
      <div class="flex h-12 items-center px-2">
        <DmTopbar partnerId={DM_STORY_PARTNER.id} placement="phone" context={panelToggle} />
      </div>
    {:else}
      <DmTopbar partnerId={DM_STORY_PARTNER.id} placement="page" context={panelToggle} />
      {#if panelToggle}
        <div
          data-desktop-titlebar-controls
          class="absolute right-3 top-0 z-30 flex h-12 items-center"
        >
          <PanelToggleButton panel={panelToggle} data-dm-context-toggle="" />
        </div>
      {/if}
    {/if}
  </div>
  {#if picked}
    <p class="px-3 py-2 text-xs text-muted-foreground" data-dm-mute-picked="">{picked}</p>
  {/if}
</ChatStoryProvider>
