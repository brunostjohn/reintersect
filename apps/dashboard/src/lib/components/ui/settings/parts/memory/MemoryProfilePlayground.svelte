<script lang="ts">
  import type { Snippet } from "svelte";
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  interface StoryProfile {
    readonly summary: string;
    readonly summaryKind?: "model" | "fallback";
  }

  type StoryProfileState = "loading" | "error" | StoryProfile;

  type StoryScope = "member" | "workspace" | "circle";

  interface Props {
    children: Snippet;
    member?: StoryProfileState;
    workspace?: StoryProfileState;
    circle?: StoryProfileState;
  }

  const HOUR_MS = 60 * 60 * 1000;
  const REFRESHED_AT = Date.now() - 3 * HOUR_MS;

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
  };

  const COMPLETE = { type: "complete" as const };
  const UNKNOWN = { type: "unknown" as const };
  const ERRORED = {
    type: "error" as const,
    error: { message: "The sync connection dropped", name: "QueryError" },
  };

  const {
    children,
    member = "loading",
    workspace = "loading",
    circle = "loading",
  }: Props = $props();

  const stateFor = (scope: StoryScope) => {
    if (scope === "workspace") return workspace;
    if (scope === "circle") return circle;

    return member;
  };

  const scopeOf = (args: unknown): StoryScope => {
    if (typeof args !== "object" || args === null || !("scopeKind" in args)) return "member";

    const scopeKind = String(args.scopeKind);

    if (scopeKind === "workspace") return "workspace";
    if (scopeKind === "circle") return "circle";

    return "member";
  };

  const profileView = (state: StoryProfileState) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };

    return {
      current: {
        id: "profile-story",
        summary: state.summary,
        summarizedAt: state.summary.length > 0 ? REFRESHED_AT : null,
        summaryKind: state.summaryKind ?? null,
      },
      details: COMPLETE,
    };
  };

  // biome-ignore lint/complexity/useMaxParams: needs to match the internals
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    args: unknown,
    queryName: string | undefined,
  ) => ({
    ...(queryName === "circles.thisCircle"
      ? { current: STORY_CIRCLE, details: COMPLETE }
      : profileView(stateFor(scopeOf(args)))),
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize,
  });
</script>

<main class="bg-background text-foreground min-h-screen">
  {@render children()}
</main>
