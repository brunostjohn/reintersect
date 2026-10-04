<script module lang="ts">
  import type { ActorIdentityKind } from "@reintersect/effect/clientUtils";
  import type { JSONContent } from "@tiptap/core";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReplyMentionCard from "./ReplyMentionCard.svelte";

  interface StoryAuthor {
    readonly id: string;
    readonly name: string;
    readonly kind?: ActorIdentityKind;
    readonly href?: string;
  }

  const { Story } = defineMeta({
    title: "Tiptap/Reply Mention Card",
    parameters: { layout: "fullscreen" },
  });

  const FRAME =
    "w-[360px] overflow-hidden rounded-xl border border-card-foreground/15 bg-primary-foreground text-primary";

  const CONTENT: JSONContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Ship the reply composer on Friday once QA signs off." }],
      },
    ],
  };

  const MEMBER: StoryAuthor = {
    id: "member-ada",
    name: "Ada Lovelace",
    href: "/people/member-ada",
  };
  const APP: StoryAuthor = { id: "app-linear", name: "Linear sync", kind: "app" };
  const AGENT: StoryAuthor = {
    id: "reintersect",
    name: m.common_labels_reintersect(),
    kind: "agent",
  };
</script>

{#snippet card(author: StoryAuthor)}
  <div class={FRAME}>
    <ReplyMentionCard
      circleName="Engineering"
      circleEmoji="🧭"
      createdAt={Date.now() - 2 * 60 * 60 * 1000}
      parentTitle="Reply composer launch"
      content={CONTENT}
      authorId={author.id}
      authorName={author.name}
      authorKind={author.kind}
      authorHref={author.href}
      href="/circles/eng/conversation/post-1"
      circleHref="/circles/eng"
    />
  </div>
{/snippet}

{#snippet themed(author: StoryAuthor)}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background p-8 text-foreground">{@render card(author)}</div>
    <div class="dark bg-background p-8 text-foreground">{@render card(author)}</div>
  </div>
{/snippet}

<Story name="Member author">{@render themed(MEMBER)}</Story>

<Story name="App author">{@render themed(APP)}</Story>

<Story name="Agent author">{@render themed(AGENT)}</Story>

<Story name="Unloaded author">{@render themed({ id: "member-ada", name: "" })}</Story>
