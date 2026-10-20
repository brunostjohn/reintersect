<script module lang="ts">
  import type { MemberStatusSource } from "$lib/presence/types";

  const HOUR_MILLIS = 3_600_000;

  export const NO_STATUS: MemberStatusSource = {
    customStatusEmoji: null,
    customStatusText: null,
    customStatusUntil: null,
    inCallSince: null,
  };

  export const STORY_STATUS: MemberStatusSource = {
    ...NO_STATUS,
    customStatusEmoji: "🌴",
    customStatusText: "Back Monday",
    customStatusUntil: Date.now() + 50 * HOUR_MILLIS,
  };

  export const STORY_EMOJI_ONLY_STATUS: MemberStatusSource = {
    ...NO_STATUS,
    customStatusEmoji: "🎧",
    customStatusUntil: Date.now() + 2 * HOUR_MILLIS,
  };

  export const STORY_IN_CALL_STATUS: MemberStatusSource = {
    ...STORY_STATUS,
    inCallSince: Date.now() - 600_000,
  };
</script>

<script lang="ts">
  import type { MemberPresence } from "@reintersect/effect/schema";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PersonConversation } from "$lib/hooks";
  import { Sidebar } from "@reintersect/ui";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { setPresenceContext } from "$lib/presence";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import PersonItem from "./PersonItem.svelte";

  interface Props {
    status?: MemberStatusSource;
    presence?: MemberPresence;
    lastName?: string;
    unreadCount?: number;
    muted?: boolean;
    theme?: StoryTheme;
  }

  const {
    status = NO_STATUS,
    presence = "online",
    lastName = "Morgan",
    unreadCount = 0,
    muted = false,
    theme,
  }: Props = $props();

  const SESSION = { memberId: "member-story", orgId: "organization-story", userId: "user-story" };

  setContext(AUTH_CTX_KEY, SESSION);
  setIdleContext();
  setPresenceContext({
    isOnline: () => presence === "online",
    presenceOf: () => presence,
  });

  const user = $derived({
    id: "user-teammate",
    firstName: "Alex",
    lastName,
    name: `Alex ${lastName}`,
    image: null,
  });

  const conversation = $derived(
    unreadCount === 0
      ? undefined
      : ({
          id: "conversation-story",
          fromMemberId: "member-teammate",
          toMemberId: SESSION.memberId,
          lastReadMessageId: null,
          unreadCount,
          messageCount: unreadCount,
          eventCount: unreadCount,
          markedUnreadAt: null,
          notificationsMutedAt: muted ? 1 : null,
          notificationsMutedUntil: null,
          createdAt: 1,
          updatedAt: 1,
        } as PersonConversation),
  );

  const materialize = () => ({
    current: undefined,
    details: { type: "complete" },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    mutate: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
    destroyView: () => undefined,
    materialize,
  });
</script>

<PrimitiveStoryFrame {theme} width="narrow">
  <div class="w-72 bg-background p-2 text-foreground">
    <Sidebar.Provider class="min-h-0">
      <Sidebar.Menu>
        <PersonItem
          id="member-teammate"
          user={user as never}
          {conversation}
          timeZone={null}
          {status}
        />
      </Sidebar.Menu>
    </Sidebar.Provider>
  </div>
</PrimitiveStoryFrame>
