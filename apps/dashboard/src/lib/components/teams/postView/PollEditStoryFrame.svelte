<script lang="ts">
  import { createId } from "@paralleldrive/cuid2";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext } from "svelte";
  import { Toaster } from "svelte-sonner";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideStoryZero, STORY_COMPLETE, STORY_UNKNOWN } from "$lib/components/zero/storyZero";
  import { editDrafts } from "$lib/stores/editDrafts.svelte";
  import EditCommentEditor from "./EditCommentEditor.svelte";
  import EditPostEditor from "./EditPostEditor.svelte";

  interface Props {
    kind: "post" | "reply";
    scenario?: "removed" | "loading" | "empty" | "saving" | "error";
  }

  const { kind, scenario = "removed" }: Props = $props();

  const STORY_TEAM_ID = "team-poll-story";

  const client = new QueryClient();
  const id = createId();
  const titleEditKey = `${id}-title`;
  const contentEditKey = `${id}-content`;
  const text = (value: string) => ({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: value }] }],
  });
  const poll = {
    id: `${id}-poll`,
    question: "When should we run the team demo?",
    options: [
      { id: `${id}-monday`, label: "Monday" },
      { id: `${id}-wednesday`, label: "Wednesday" },
    ],
    allowMultiple: false,
    closesAt: null,
    published: true,
  };

  const originalContent = $derived(
    scenario === "empty" || scenario === "loading"
      ? text("The current conversation.")
      : { type: "doc", content: [{ type: "poll", attrs: poll }] },
  );

  editDrafts.start(titleEditKey, text("Team demo"));
  editDrafts.start(contentEditKey, text("We will confirm the time at standup."));
  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, { memberId: "member-story", orgId: "org-story", userId: "user-story" });
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  const zero = provideStoryZero(() => ({
    current: scenario === "empty" || scenario === "loading" ? [] : [{ ...poll, firstVotedAt: 1 }],
    details: scenario === "loading" ? STORY_UNKNOWN : STORY_COMPLETE,
  }));
  setContext(ZERO_CONTEXT_KEY, {
    ...zero,
    mutateRaw: () => ({
      client: Promise.resolve({ type: "success" }),
      server:
        scenario === "saving"
          ? new Promise(() => undefined)
          : Promise.resolve(
              scenario === "error"
                ? {
                    type: "error",
                    error: { type: "app", message: "The poll changed before this save." },
                  }
                : { type: "success" },
            ),
    }),
  });
  onDestroy(() => {
    editDrafts.cancel(titleEditKey);
    editDrafts.cancel(contentEditKey);
    client.clear();
  });
</script>

<QueryClientProvider {client}>
  <Tooltip.Provider>
    <div class="min-h-72 max-w-2xl bg-background p-6 text-foreground">
      {#if kind === "post"}
        <EditPostEditor
          {originalContent}
          postId={id}
          teamId={STORY_TEAM_ID}
          external={false}
          {titleEditKey}
          {contentEditKey}
        />
      {:else}
        <EditCommentEditor
          {originalContent}
          postId={id}
          teamId={STORY_TEAM_ID}
          commentId={`${id}-reply`}
          editKey={contentEditKey}
        />
      {/if}
    </div>
  </Tooltip.Provider>
</QueryClientProvider>

<Toaster duration={3_600_000} closeButton />
