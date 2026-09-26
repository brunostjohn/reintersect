<script module lang="ts">
  import type { BookmarkRow } from "./types";

  export const STORY_BOOKMARK_TEAM_ID = "team-story";

  export const STORY_FAVICON = { id: "favicon-1", key: "web/favicons/favicon-1/abc" };

  const STORY_BOOKMARK_RESOURCES = [
    {
      externalRef: "web:https://www.google.com/",
      details: {
        _tag: "web",
        version: 1,
        webPageId: "web-page-google",
        host: "www.google.com",
        crawlStatus: "ready",
        favicon: STORY_FAVICON,
      },
    },
  ];

  const CREATED_AT = Date.UTC(2026, 8, 1, 9, 0, 0);

  const bookmark = (
    row: Omit<BookmarkRow, "teamId" | "addedByMemberId" | "createdAt" | "updatedAt">,
  ) => ({
    ...row,
    teamId: STORY_BOOKMARK_TEAM_ID,
    addedByMemberId: "member-story",
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  });

  export const STORY_BOOKMARK_LINK = bookmark({
    id: "bookmark-reintersect",
    parentId: null,
    kind: "link",
    name: "Reintersect",
    href: "https://reintersect.com",
    emoji: "👺",
    position: "a0",
  });

  export const STORY_BOOKMARK_LINKS: ReadonlyArray<BookmarkRow> = [
    STORY_BOOKMARK_LINK,
    bookmark({
      id: "bookmark-google",
      parentId: null,
      kind: "link",
      name: "Google",
      href: "https://www.google.com",
      emoji: null,
      position: "a1",
    }),
    bookmark({
      id: "bookmark-launch",
      parentId: null,
      kind: "link",
      name: "Launch checklist",
      href: "https://linear.app/reintersect/launch",
      emoji: "custom:emoji-1",
      position: "a2",
    }),
  ];

  export const STORY_BOOKMARK_FOLDER = bookmark({
    id: "bookmark-team-docs",
    parentId: null,
    kind: "folder",
    name: "Team docs",
    href: null,
    emoji: null,
    position: "a3",
  });

  export const STORY_BOOKMARK_FOLDER_CHILDREN: ReadonlyArray<BookmarkRow> = [
    bookmark({
      id: "bookmark-principles",
      parentId: STORY_BOOKMARK_FOLDER.id,
      kind: "link",
      name: "Design principles",
      href: "https://www.notion.so/design-principles",
      emoji: "📐",
      position: "a0",
    }),
    bookmark({
      id: "bookmark-roadmap",
      parentId: STORY_BOOKMARK_FOLDER.id,
      kind: "link",
      name: "Roadmap",
      href: "https://docs.google.com/document/d/roadmap",
      emoji: null,
      position: "a1",
    }),
  ];
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type { MyCirclesResult } from "$lib/customEmoji";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array } from "effect";
  import { onMount, setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import {
    makeStoryCustomEmojiStore,
    STORY_CUSTOM_EMOJI_ROWS,
  } from "$lib/customEmoji/storyCustomEmoji";
  import { bookmarkDialogState, deleteFolderDialogState } from "./bookmarkDialogState.svelte";
  import CircleBookmarks from "./CircleBookmarks.svelte";

  interface Props {
    state: "loading" | "error" | "empty" | "populated";
    admin: boolean;
    withFolders?: boolean;
    customEmojiUnavailable?: boolean;
    setup?: () => void;
    children?: Snippet;
  }

  const {
    state,
    admin,
    withFolders = false,
    customEmojiUnavailable = false,
    setup,
    children,
  }: Props = $props();

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const SETTLED = Promise.resolve({ type: "success" as const });
  const STORY_CIRCLES: MyCirclesResult = [];

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const bookmarkRows = $derived(
    withFolders
      ? [...STORY_BOOKMARK_LINKS, STORY_BOOKMARK_FOLDER, ...STORY_BOOKMARK_FOLDER_CHILDREN]
      : STORY_BOOKMARK_LINKS,
  );
  const customEmojiRows = $derived(
    customEmojiUnavailable
      ? Array.filter(STORY_CUSTOM_EMOJI_ROWS, (row) => row.id !== "emoji-1")
      : STORY_CUSTOM_EMOJI_ROWS,
  );

  const bookmarksView = () => {
    if (state === "loading") return { current: [], details: STORY_UNKNOWN };
    if (state === "error") return { current: [], details: STORY_ERRORED };
    if (state === "empty") return { current: [], details: STORY_COMPLETE };

    return { current: bookmarkRows, details: STORY_COMPLETE };
  };

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "teamBookmarks.forCircle") return bookmarksView();
    if (queryName === "connectorResources.byRefs") {
      return { current: STORY_BOOKMARK_RESOURCES, details: STORY_COMPLETE };
    }
    if (queryName === "customEmoji.workspace") {
      return { current: customEmojiRows, details: STORY_COMPLETE };
    }
    if (queryName === "circles.meMember") {
      return {
        current: { id: STORY_ZERO_SESSION.memberId, role: admin ? "admin" : "member" },
        details: STORY_COMPLETE,
      };
    }
    if (queryName === "people.meMember") {
      return {
        current: {
          id: STORY_ZERO_SESSION.memberId,
          role: admin ? "admin" : "member",
          user: { firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null },
        },
        details: STORY_COMPLETE,
      };
    }
    if (queryName === "orgs.current") {
      return {
        current: { id: STORY_ZERO_SESSION.orgId, name: "Reintersect", logo: null },
        details: STORY_COMPLETE,
      };
    }

    return { current: undefined, details: STORY_COMPLETE };
  };

  // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    _args: unknown,
    queryName: string | undefined,
  ) => ({
    get current() {
      return viewFor(queryName).current;
    },
    get details() {
      return viewFor(queryName).details;
    },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    activeSubscription: undefined,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    subscriptions: [],
    usesPublicEmailDomain: false,
  });
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_ZERO_SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    destroyView: () => undefined,
    materialize,
    mutate: () => ({ client: SETTLED, server: SETTLED }),
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles: STORY_CIRCLES })));

  onMount(() => {
    setup?.();

    return () => {
      bookmarkDialogState.open = false;
      deleteFolderDialogState.open = false;
    };
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main class="min-h-screen bg-background px-4 py-10 text-foreground sm:px-8">
      {#if children}
        {@render children()}
      {:else}
        <div class="w-[260px] rounded-lg border bg-sidebar p-3 text-sidebar-foreground">
          <CircleBookmarks teamId={STORY_BOOKMARK_TEAM_ID} rows={bookmarkRows} canManage={admin} />
        </div>
      {/if}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
