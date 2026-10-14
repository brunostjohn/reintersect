<script module lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import type {
    MemberStatusSource,
    PresenceChoice,
    PresenceOverrideSource,
  } from "$lib/presence/types";

  export type StatusStoryCustom = "none" | "set" | "emojiOnly" | "long";

  export type StatusStorySurface = "menu" | "dialog" | "closed";

  const HOUR_MILLIS = 3_600_000;

  export const STATUS_STORY_MEMBER_ID = "member-story";

  const STORY_USER = { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null };

  const CUSTOM_STATUSES = {
    none: { customStatusEmoji: null, customStatusText: null, customStatusUntil: null },
    set: {
      customStatusEmoji: "🌴",
      customStatusText: "On holiday, back Monday",
      customStatusUntil: Date.now() + 50 * HOUR_MILLIS,
    },
    emojiOnly: {
      customStatusEmoji: "🎧",
      customStatusText: null,
      customStatusUntil: Date.now() + 2 * HOUR_MILLIS,
    },
    long: {
      customStatusEmoji: "custom:emoji-1",
      customStatusText:
        "Heads down on the launch review, then out for the afternoon. Ping Fabia if anything is on fire, ok?",
      customStatusUntil: null,
    },
  } satisfies Record<StatusStoryCustom, unknown>;

  const SHOWN_PRESENCE = {
    online: "online",
    idle: "idle",
    dnd: "dnd",
    invisible: "offline",
  } satisfies Record<PresenceChoice, MemberPresence>;
</script>

<script lang="ts">
  import type { Types } from "effect";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { m } from "@reintersect/copy/messages";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { Button, DropdownContextMenu } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, type StoryZeroMutation, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import UserFooterIdentity from "$lib/components/ui/sidebar/UserFooterIdentity.svelte";
  import {
    makeStoryCustomEmojiStore,
    STORY_CUSTOM_EMOJI_ROWS,
  } from "$lib/customEmoji/storyCustomEmoji";
  import { setPresenceContext } from "$lib/presence";
  import { useActivePresenceOverride, useMemberStatus } from "$lib/presence/customStatus.svelte";
  import CustomStatusDialog from "./CustomStatusDialog.svelte";
  import StatusMenuItems from "./StatusMenuItems.svelte";

  interface Props {
    custom?: StatusStoryCustom;
    presence?: PresenceChoice;
    presenceForever?: boolean;
    inCall?: boolean;
    surface?: StatusStorySurface;
    theme?: StoryTheme;
  }

  const {
    custom = "none",
    presence = "online",
    presenceForever = false,
    inCall = false,
    surface = "menu",
    theme,
  }: Props = $props();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const member = $state<Types.Mutable<MemberStatusSource & PresenceOverrideSource>>(
    untrack(() => ({
      ...CUSTOM_STATUSES[custom],
      inCallSince: inCall ? Date.now() - 600_000 : null,
      presenceOverride: presence === "online" ? null : presence,
      presenceOverrideUntil:
        presence === "online" || presenceForever ? null : Date.now() + HOUR_MILLIS,
    })),
  );

  const memberStatus = useMemberStatus(() => member);
  const presenceOverride = useActivePresenceOverride(() => member);

  let menuOpen = $state(untrack(() => surface === "menu"));
  let dialogOpen = $state(untrack(() => surface === "dialog"));

  const applyMutation = ({ mutatorName, args }: StoryZeroMutation) => {
    const values = args as Record<string, never>;

    if (mutatorName === "member.setPresenceOverride") {
      member.presenceOverride = values.override;
      member.presenceOverrideUntil = values.until;
    }
    if (mutatorName === "member.setCustomStatus") {
      member.customStatusEmoji = values.emoji;
      member.customStatusText = values.text;
      member.customStatusUntil = values.until;
    }
    if (mutatorName === "member.clearCustomStatus") {
      member.customStatusEmoji = null;
      member.customStatusText = null;
      member.customStatusUntil = null;
    }
  };

  setStoryZero(
    (queryName) => {
      if (queryName === "customEmoji.workspace") {
        return { current: STORY_CUSTOM_EMOJI_ROWS, details: COMPLETE };
      }
      if (queryName === "orgs.current") {
        return {
          current: { id: "organization-story", name: "Reintersect", logo: null },
          details: COMPLETE,
        };
      }

      return { current: undefined, details: COMPLETE };
    },
    (mutation) => Promise.resolve(applyMutation(mutation)),
  );
  setContext(AUTH_CTX_KEY, {
    memberId: STATUS_STORY_MEMBER_ID,
    orgId: "organization-story",
    userId: "user-story",
  });
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles: [] })));

  const shownPresence = () => SHOWN_PRESENCE[presenceOverride.current?.override ?? "online"];

  setPresenceContext({
    isOnline: () => shownPresence() === "online",
    presenceOf: shownPresence,
  });
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} width="narrow">
    <div class="w-72 px-2" data-status-story="">
      <DropdownContextMenu.Root bind:dropdownOpen={menuOpen}>
        <DropdownContextMenu.Area class="flex w-full" shouldOpen={() => false}>
          <DropdownContextMenu.Button>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="ghost"
                class="flex h-auto w-full flex-row items-center justify-start gap-2 p-2"
              >
                <UserFooterIdentity
                  memberId={STATUS_STORY_MEMBER_ID}
                  user={STORY_USER}
                  subtitle="Founder"
                  status={memberStatus.displayed}
                />
              </Button>
            {/snippet}
          </DropdownContextMenu.Button>
        </DropdownContextMenu.Area>
        <DropdownContextMenu.Content
          mobileAccessibleLabel={m.sidebar_account_menu_label()}
          dropdownClass="w-[--bits-dropdown-menu-anchor-width] min-w-56 rounded-lg"
          dropdownAlign="end"
          dropdownSideOffset={4}
        >
          <StatusMenuItems
            customStatus={memberStatus.custom}
            inCall={memberStatus.inCall}
            presenceOverride={presenceOverride.current}
            timeZone="Europe/Dublin"
            onEditStatus={() => (dialogOpen = true)}
          />
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
      <CustomStatusDialog
        bind:open={dialogOpen}
        status={memberStatus.custom}
        timeZone="Europe/Dublin"
      />
    </div>
  </PrimitiveStoryFrame>
</QueryClientProvider>
