<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryZeroView } from "$lib/components/agents/storyZero";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Order, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { CustomEmojiStore } from "$lib/customEmoji";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";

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

  interface CreatedRow {
    readonly id: string;
    readonly createdAt: number;
  }

  interface Props {
    children: Snippet;
    emoji?: StoryEmojiState;
    manager?: boolean;
    circleMember?: boolean;
  }

  const { children, emoji = [], manager = true, circleMember = true }: Props = $props();

  const DAY_MS = 24 * 60 * 60 * 1000;
  const NOW = Date.UTC(2026, 8, 24, 12, 0, 0);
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

  const PageArgs = Schema.Struct({
    teamId: Schema.NullOr(Schema.String),
    limit: Schema.Number,
    dir: Schema.Literal("forward", "backward"),
    start: Schema.NullOr(Schema.Struct({ id: Schema.String, createdAt: Schema.Number })),
  });
  const RowArgs = Schema.Struct({ teamId: Schema.NullOr(Schema.String), id: Schema.String });
  const ByNameArgs = Schema.Struct({ name: Schema.String });

  const byCreation = Order.combine(
    Order.mapInput(Order.number, (row: CreatedRow) => row.createdAt),
    Order.mapInput(Order.string, (row: CreatedRow) => row.id),
  );

  const appShell = setAppShellContext();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const state = untrack(() => emoji);
  const views = new Map<string, StoryZeroView>();

  const addedByMember = (memberId: string | null) => {
    const person = memberId === null ? undefined : PEOPLE[memberId];

    return person === undefined
      ? undefined
      : { id: memberId, user: { ...person, name: null, image: null, imageTransformedAt: null } };
  };

  const toRow = (story: StoryEmoji) => {
    const createdAt = NOW - (story.daysAgo ?? 3) * DAY_MS;
    const addedByMemberId =
      story.addedByMemberId === undefined ? "member-story" : story.addedByMemberId;

    return {
      id: story.id,
      organizationId: STORY_SESSION.orgId,
      teamId: story.teamId ?? null,
      addedByMemberId,
      addedByMember: addedByMember(addedByMemberId),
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

  const rows =
    state === "loading" || state === "error" ? [] : Array.sort(state.map(toRow), byCreation);
  const listed = (teamId: string | null) =>
    Array.filter(rows, (row) => row.deletedAt === null && row.teamId === teamId);

  const settled = (build: () => unknown) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    return { current: build(), details: COMPLETE };
  };

  const page = (args: unknown) =>
    settled(() => {
      const { teamId, limit, dir, start } = Schema.decodeUnknownSync(PageArgs)(args);
      const scoped = listed(teamId);

      if (dir === "forward") {
        const after =
          start === null ? scoped : Array.filter(scoped, (row) => byCreation(row, start) > 0);

        return Array.take(after, limit);
      }

      const before =
        start === null ? scoped : Array.filter(scoped, (row) => byCreation(row, start) < 0);

      return Array.take(Array.reverse(before), limit);
    });

  const single = (args: unknown) =>
    settled(() => {
      const { teamId, id } = Schema.decodeUnknownSync(RowArgs)(args);

      return listed(teamId).find((row) => row.id === id);
    });

  const holderOf = (args: unknown) => {
    const { name } = Schema.decodeUnknownSync(ByNameArgs)(args);
    const holder = rows.find(
      (row) =>
        row.deletedAt === null &&
        (row.activeName === name || row.aliases.some((alias) => alias.name === name)),
    );

    return { current: holder, details: COMPLETE };
  };

  const buildView = (queryName: string | undefined, args: unknown) => {
    if (queryName === "customEmoji.workspace") return settled(() => rows);
    if (queryName === "customEmoji.page") return page(args);
    if (queryName === "customEmoji.row") return single(args);
    if (queryName === "customEmoji.byName") return holderOf(args);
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

  const viewFor = (queryName: string | undefined, args: unknown) => {
    const key = `${queryName}:${JSON.stringify(args)}`;
    const cached = views.get(key);

    if (cached !== undefined) return cached;

    const view = buildView(queryName, args);
    views.set(key, view);

    return view;
  };

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setStoryZero(viewFor, async () => undefined, STORY_SESSION);

  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const store = new CustomEmojiStore(() => ({ circles: circlesQuery.current ?? [] }));

  setCustomEmojiAdapter(store);
</script>

<main
  bind:this={appShell.mainContent}
  class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground"
>
  <QueryClientProvider client={queryClient}>{@render children()}</QueryClientProvider>
</main>
