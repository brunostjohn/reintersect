<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";

  type Scenario = "none" | "post_reply" | "thread_reply" | "post_quote";

  const { Story } = defineMeta({
    title: "Dashboard/Posts/Video moments",
    parameters: { layout: "fullscreen" },
  });

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };
  const STORY_POST = { id: "post-story" };
  const ROOT_REPLY_ID = "reply-story";
  const SETTLED = Promise.resolve({ type: "success" as const });

  const MOMENT = { assetId: "file-upload-story", timeMs: 42_000, label: "Onboarding walkthrough" };
  const QUOTE = {
    ...MOMENT,
    timeMs: 83_000,
    text: "We lose most people on the second screen, before they invite anyone.",
  };
</script>

<script lang="ts">
  import { createTiptap, provideVideoPlayerRegistry, Tiptap } from "@reintersect/tiptap-svelte";
  import { Button, Tooltip } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { providePostVideoMoments } from "$lib/components/teams/postView/postVideoMoments.svelte";
  import { provideThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(Symbol.for("zero-mutation-reporter"), () => undefined);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      current: undefined,
      details: { type: "complete" },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
    mutateRaw: () => ({ client: SETTLED, server: SETTLED }),
  });

  const threadComposer = provideThreadComposerState();
  provideVideoPlayerRegistry();
  const moments = providePostVideoMoments(() => STORY_POST);
  const postActions = moments.actionsFor({ kind: "post" });
  const threadActions = moments.actionsFor({ kind: "thread", rootReplyId: ROOT_REPLY_ID });

  const replyComposer = createTiptap({ type: "comments", placeholder: "Leave a reply..." });

  moments.registerComposer((nodes) => {
    replyComposer.editor.chain().focus("end").insertContent(nodes).run();
  });

  const runScenario = (scenario: Scenario) => {
    if (scenario === "post_reply") postActions.replyAt(MOMENT);
    if (scenario === "thread_reply") threadActions.replyAt(MOMENT);
    if (scenario === "post_quote") postActions.quoteAt(QUOTE);
  };

  const startScenario = (scenario: Scenario) => () => {
    const timer = setTimeout(() => runScenario(scenario));

    return () => clearTimeout(timer);
  };
</script>

{#snippet playground(scenario: Scenario)}
  <Tooltip.Provider>
    <main
      class="min-h-screen bg-background p-4 text-foreground sm:p-8"
      {@attach startScenario(scenario)}
    >
      <div class="mx-auto flex max-w-2xl flex-col gap-4">
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="outline" onclick={() => postActions.replyAt(MOMENT)}>
            Reply at 0:42
          </Button>
          <Button size="sm" variant="outline" onclick={() => threadActions.replyAt(MOMENT)}>
            Reply at 0:42 in thread
          </Button>
          <Button size="sm" variant="outline" onclick={() => postActions.quoteAt(QUOTE)}>
            Quote 1:23
          </Button>
        </div>

        <section
          aria-label="Reply composer"
          class="flex flex-col gap-2 rounded-xl border border-border/70 bg-muted/50 p-2 sm:p-4"
        >
          <p class="text-[13px] text-muted-foreground">
            {threadComposer.floatingTargetId === null ? "Replying to post" : "Replying in thread"}
          </p>
          <Tiptap controller={replyComposer} />
        </section>
      </div>
    </main>
  </Tooltip.Provider>
{/snippet}

<Story asChild name="Empty"> {@render playground("none")} </Story>

<Story asChild name="Reply at into post composer"> {@render playground("post_reply")} </Story>

<Story asChild name="Reply at into thread composer"> {@render playground("thread_reply")} </Story>

<Story asChild name="Quote into post composer"> {@render playground("post_quote")} </Story>
