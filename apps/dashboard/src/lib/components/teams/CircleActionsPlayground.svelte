<script module lang="ts">
  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };
  const STORY_CIRCLE = {
    id: "team-story",
    emoji: "🎛️",
    name: "Design systems",
    slug: "design-systems",
    visibility: "private",
    teamMembers: [],
  };
  const COMPLETE = { type: "complete" as const };
  const SETTLED = Promise.resolve({ type: "success" as const });
  const MUTED_SINCE = Date.UTC(2026, 8, 22, 9, 0, 0);
  const UNMUTED_MEMBER = { notificationsMutedAt: null, notificationsMutedUntil: null };
  const MUTED_MEMBER = { notificationsMutedAt: MUTED_SINCE, notificationsMutedUntil: null };
</script>

<script lang="ts">
  import { DropdownContextMenu, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import ConnectDialog from "$lib/components/connect/ConnectDialog.svelte";
  import { useConnectRequest } from "$lib/components/connect/connectRequest.svelte";
  import {
    STORY_BOOKMARK_FOLDER,
    STORY_BOOKMARK_FOLDER_CHILDREN,
    STORY_BOOKMARK_LINKS,
  } from "$lib/components/teams/bookmarks/CircleBookmarksPlayground.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { useCircleNotificationMute, useCircleReadState } from "$lib/hooks";
  import CircleActions from "./CircleActions.svelte";

  interface Props {
    menu?: "dropdown" | "contextMenu";
    admin?: boolean;
    unread?: boolean;
    muted?: boolean;
    showBookmarkActions?: boolean;
    external?: "none" | "unconnected" | "host" | "mirror";
  }

  const {
    menu = "dropdown",
    admin = true,
    unread = false,
    muted = false,
    showBookmarkActions = false,
    external = "none",
  }: Props = $props();

  const OWN_PEER_ROLES = { host: "host", mirror: "peer" } as const;

  const connectRequest = useConnectRequest();

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "circles.thisCircle") {
      return {
        current: {
          ...STORY_CIRCLE,
          external: external !== "none",
          bookmarks: [
            ...STORY_BOOKMARK_LINKS,
            STORY_BOOKMARK_FOLDER,
            ...STORY_BOOKMARK_FOLDER_CHILDREN,
          ],
        },
        details: COMPLETE,
      };
    }
    if (queryName === "connect.forCircle") {
      return {
        current:
          external === "host" || external === "mirror"
            ? { connectionId: "connection-story", role: OWN_PEER_ROLES[external] }
            : undefined,
        details: COMPLETE,
      };
    }
    if (queryName === "circles.meMember") {
      return {
        current: { id: STORY_SESSION.memberId, role: admin ? "owner" : "member" },
        details: COMPLETE,
      };
    }

    return { current: [], details: COMPLETE };
  };

  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    _args: unknown,
    queryName: string | undefined,
  ) => ({
    ...viewFor(queryName),
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize,
    mutate: () => ({ client: SETTLED, server: SETTLED }),
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });

  const circleMute = useCircleNotificationMute(() => ({
    member: muted ? MUTED_MEMBER : UNMUTED_MEMBER,
    teamSlug: STORY_CIRCLE.slug,
  }));
  const circleRead = useCircleReadState(() => ({
    isUnread: unread,
    teamId: STORY_CIRCLE.id,
    chatEntryId: null,
  }));
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
    <div class="mx-auto w-full max-w-[280px] rounded-lg border bg-sidebar p-2">
      <DropdownContextMenu.Root
        dropdownOpen={menu === "dropdown"}
        contextMenuOpen={menu === "contextMenu"}
      >
        <DropdownContextMenu.Area
          class="flex h-8 items-center gap-2 rounded-md px-2 text-sm text-sidebar-foreground"
        >
          <span class="flex size-4 shrink-0 items-center justify-center">{STORY_CIRCLE.emoji}</span>
          <span class="truncate">{STORY_CIRCLE.name}</span>
          <span class="ml-auto">
            <DropdownContextMenu.Button />
          </span>
        </DropdownContextMenu.Area>

        <DropdownContextMenu.Content mobileAccessibleLabel="Circle actions">
          <CircleActions
            slug={STORY_CIRCLE.slug}
            {circleMute}
            {circleRead}
            notificationMode="relevant"
            {showBookmarkActions}
            onLeaveRequest={() => undefined}
            onConnectRequest={connectRequest.request}
          />
        </DropdownContextMenu.Content>
      </DropdownContextMenu.Root>
    </div>
  </main>
  {#if connectRequest.dialogProps}
    <ConnectDialog {...connectRequest.dialogProps} teamId={STORY_CIRCLE.id} />
  {/if}
</QueryClientProvider>
