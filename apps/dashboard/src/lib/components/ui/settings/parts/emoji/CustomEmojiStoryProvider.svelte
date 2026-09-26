<script lang="ts">
  import type { Snippet } from "svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { useZeroQuery, ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { CustomEmojiStore } from "$lib/customEmoji";

  interface StoryEmoji {
    readonly id: string;
    readonly name: string;
    readonly teamId?: string | null;
    readonly addedByMemberId?: string | null;
    readonly meaning?: string;
    readonly aliases?: ReadonlyArray<string>;
    readonly caption?: string;
    readonly animated?: boolean;
    readonly deleted?: boolean;
    readonly daysAgo?: number;
  }

  type StoryEmojiState = "loading" | "error" | ReadonlyArray<StoryEmoji>;

  interface Props {
    children: Snippet;
    emoji?: StoryEmojiState;
    manager?: boolean;
    circleMember?: boolean;
  }

  const { children, emoji = [], manager = true, circleMember = true }: Props = $props();

  const MUTATION_REPORTER_KEY = Symbol.for("zero-mutation-reporter");
  const DAY_MS = 24 * 60 * 60 * 1000;
  const NOW = Date.UTC(2026, 8, 24, 12, 0, 0);
  const COMPLETE = { type: "complete" as const };
  const UNKNOWN = { type: "unknown" as const };
  const ERRORED = {
    type: "error" as const,
    error: { message: "The sync connection dropped", name: "QueryError" },
  };
  const SETTLED = Promise.resolve({ type: "success" as const });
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
    visibility: "public",
    teamMembers: [],
  };
  const PEOPLE: Record<string, { firstName: string; lastName: string }> = {
    "member-story": { firstName: "Bruno", lastName: "St John" },
    "member-alex": { firstName: "Alex", lastName: "Moreno" },
    "member-priya": { firstName: "Priya", lastName: "Raman" },
  };

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  const toRow = (story: StoryEmoji) => {
    const createdAt = NOW - (story.daysAgo ?? 3) * DAY_MS;

    return {
      id: story.id,
      organizationId: STORY_SESSION.orgId,
      teamId: story.teamId ?? null,
      addedByMemberId: story.addedByMemberId === undefined ? "member-story" : story.addedByMemberId,
      name: story.name,
      activeName: story.deleted ? null : story.name,
      image: `storybook/emoji/${story.name}.png`,
      imageTransformedAt: null,
      imageAnimated: story.animated ?? false,
      colourMap: null,
      meaning: story.meaning ?? null,
      caption: story.caption ?? null,
      captionedAt: story.caption === undefined ? null : createdAt,
      deletedAt: story.deleted ? createdAt + DAY_MS : null,
      createdAt,
      updatedAt: createdAt,
      aliases: (story.aliases ?? []).map((name) => ({
        id: `${story.id}-alias-${name}`,
        organizationId: STORY_SESSION.orgId,
        customEmojiId: story.id,
        name,
        createdAt,
      })),
    };
  };

  const emojiView = () => {
    if (emoji === "loading") return { current: [], details: UNKNOWN };
    if (emoji === "error") return { current: [], details: ERRORED };

    return { current: emoji.map(toRow), details: COMPLETE };
  };

  const personView = (args: unknown) => {
    const memberId =
      typeof args === "object" && args !== null && "memberId" in args ? String(args.memberId) : "";
    const person = PEOPLE[memberId];

    return {
      current: person
        ? { id: memberId, user: { ...person, name: null, image: null, imageTransformedAt: null } }
        : undefined,
      details: COMPLETE,
    };
  };

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "customEmoji.workspace") return emojiView();
    if (queryName === "people.person") return personView(args);
    if (queryName === "circles.thisCircle") return { current: STORY_CIRCLE, details: COMPLETE };
    if (queryName === "circles.myCircles") {
      return {
        current: circleMember
          ? [{ teamId: STORY_CIRCLE.id, role: manager ? "owner" : "member", team: STORY_CIRCLE }]
          : [],
        details: COMPLETE,
      };
    }
    if (queryName === "people.meMember") {
      return {
        current: { id: STORY_SESSION.memberId, role: manager ? "owner" : "member" },
        details: COMPLETE,
      };
    }
    if (queryName === "orgs.current") {
      return {
        current: {
          id: STORY_SESSION.orgId,
          name: "Reintersect",
          logo: null,
          imageTransformedAt: null,
        },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  };

  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => ({
    get current() {
      return viewFor(queryName, args).current;
    },
    get details() {
      return viewFor(queryName, args).details;
    },
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(MUTATION_REPORTER_KEY, () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize,
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });

  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const store = new CustomEmojiStore(() => ({ circles: circlesQuery.current ?? [] }));

  setCustomEmojiAdapter(store);
</script>

<main class="min-h-screen bg-background text-foreground">
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
