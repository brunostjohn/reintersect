<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import { setContext } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import ThreadFooter from "./ThreadFooter.svelte";

  export type ThreadFooterStoryMode = "empty" | "typing" | "floating" | "loading" | "unavailable";

  interface Props {
    children: Snippet;
    mode: ThreadFooterStoryMode;
  }

  const POST_ID = "post-story";
  const ROOT_REPLY_ID = "reply-story";
  const TYPING_MEMBER_ID = "member-typing";

  const AUTH_CONTEXT: AuthContext = {
    memberId: "member-viewer",
    orgId: "organization-story",
    userId: "user-viewer",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const STORY_MEMBER = {
    id: TYPING_MEMBER_ID,
    user: {
      firstName: "Riley",
      lastName: "Chen",
      image: null,
    },
  };

  const COMPLETE = { type: "complete" as const };
  const UNKNOWN = { type: "unknown" as const };
  const UNAVAILABLE = {
    type: "error" as const,
    error: { message: "The people directory is unavailable", name: "QueryError" },
  };

  const { children, mode }: Props = $props();

  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);

  const composer = provideThreadComposerState({ floating: true });
  const activity = setRealtimeActivityContext();

  activity.registerTypingScope = () => () => {};
  activity.stopTyping = () => {};
  activity.getTypers = () => (mode === "empty" ? [] : [TYPING_MEMBER_ID]);

  const viewFor = () => {
    if (mode === "loading") return { current: [], details: UNKNOWN };
    if (mode === "unavailable") return { current: [], details: UNAVAILABLE };

    return { current: [STORY_MEMBER], details: COMPLETE };
  };

  // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
  const materialize = (
    _query: unknown,
    _refetch: () => void,
    _options: unknown,
    _args: unknown,
    _queryName: string | undefined,
  ) => ({
    ...viewFor(),
    destroy: () => undefined,
    updateTTL: () => undefined,
  });

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: AUTH_CONTEXT,
    current: {},
    destroyView: () => undefined,
    materialize,
  });

  $effect(() => {
    if (mode === "floating") {
      composer.open(ROOT_REPLY_ID);
      return;
    }

    composer.clearFloatingTarget();
  });
</script>

<main class="bg-background text-foreground min-h-screen px-4 py-12 sm:px-8">
  <div class="mx-auto max-w-2xl space-y-4">
    <section class="overflow-hidden rounded-xl border border-border/70 bg-card shadow-sm">
      <div class="space-y-3 p-5">
        <p class="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">
          Post view
        </p>
        <h1 class="text-base font-semibold">A focused thread keeps its footer in the flow</h1>
        <p class="text-sm leading-6 text-muted-foreground">
          The footer keeps the reply row measured while presence activity changes around it.
        </p>
      </div>
      <div class="border-t border-border/70 bg-muted/20">
        <ThreadFooter postId={POST_ID} rootReplyId={ROOT_REPLY_ID} composerOpen={false} />
      </div>
    </section>

    <div
      class="rounded-lg border border-border/60 bg-card/70 px-4 py-3 text-xs text-muted-foreground"
    >
      {@render children()}
    </div>
  </div>
</main>
