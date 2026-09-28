<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import DecisionMentionCard from "./DecisionMentionCard.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Mention Cards/Decision",
  });

  const createdAt = Date.now() - 30 * 60 * 1000;
  const supersededAt = Date.now() - 2 * 24 * 60 * 60 * 1000;
  const decisionContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "Keep the weekly planning ritual",
            marks: [{ type: "bold" }],
          },
          { type: "text", text: "; " },
          {
            type: "mention",
            attrs: { id: "austin", text: "Austin Powers", itemType: "person" },
          },
          { type: "text", text: " will use the Friday review to adjust priorities." },
        ],
      },
    ],
  };
  const longDecisionContent = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          {
            type: "text",
            text: "The longer decision summary tests the two-line excerpt boundary while retaining enough context to make the reference useful before someone opens the full decision drawer. Additional detail continues beyond the visible preview and should stay out of the card's compact layout.",
          },
        ],
      },
    ],
  };
  const openDecision = () => undefined;
  const openCurrent = () => undefined;

  const THREAD_SURFACE =
    "bg-muted/50 p-6 text-foreground [--thread-edge:color-mix(in_srgb,theme(colors.card.foreground)_15%,transparent)] [--thread-surface:color-mix(in_srgb,theme(colors.muted.DEFAULT)_50%,theme(colors.background))]";
  const INLINE_FRAME =
    "w-[440px] max-w-full overflow-hidden rounded-xl border border-[color:var(--thread-edge,hsl(var(--border)/0.7))] bg-[var(--thread-surface,hsl(var(--background)))]";
  const INLINE_CONTRIBUTORS = [
    { id: "austin", name: "Austin Powers" },
    { id: "jane", name: "Jane Doe" },
    { id: "sam", name: "Sam Rivera" },
  ];
</script>

{#snippet inlineCard(status: "current" | "superseded" | "removed")}
  <div class={INLINE_FRAME}>
    <DecisionMentionCard
      variant="inline"
      {status}
      title="Ship the migration behind a flag on Friday"
      content={decisionContent}
      {createdAt}
      supersededAt={status === "superseded" ? supersededAt : null}
      replyCount={14}
      contributors={INLINE_CONTRIBUTORS}
      currentResolverName="Austin"
      onopen={openDecision}
      oncurrent={openCurrent}
    />
  </div>
{/snippet}

{#snippet onThread(status: "current" | "superseded" | "removed")}
  <div class="grid grid-cols-1 lg:grid-cols-2">
    <div class="bg-background">
      <div class={THREAD_SURFACE}>{@render inlineCard(status)}</div>
    </div>
    <div class="dark bg-background">
      <div class={THREAD_SURFACE}>{@render inlineCard(status)}</div>
    </div>
  </div>
{/snippet}

<Story name="Inline current" parameters={{ layout: "fullscreen" }}>
  {@render onThread("current")}
</Story>

<Story name="Inline superseded" parameters={{ layout: "fullscreen" }}>
  {@render onThread("superseded")}
</Story>

<Story name="Inline removed" parameters={{ layout: "fullscreen" }}>
  {@render onThread("removed")}
</Story>

<Story name="Current">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      status="current"
      circleName="Product"
      circleEmoji="✨"
      circleHref="#product"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      content={decisionContent}
      {createdAt}
      replyCount={50}
      contributors={[
        { id: "austin", name: "Austin Powers" },
        { id: "jane", name: "Jane Doe" },
        { id: "sam", name: "Sam Rivera" },
      ]}
      onopen={openDecision}
    />
  </div>
</Story>

<Story name="Superseded">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      status="superseded"
      circleName="Product"
      circleEmoji="✨"
      circleHref="#product"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      content={decisionContent}
      {createdAt}
      {supersededAt}
      replyCount={50}
      contributors={[
        { id: "austin", name: "Austin Powers" },
        { id: "jane", name: "Jane Doe" },
        { id: "sam", name: "Sam Rivera" },
      ]}
      currentResolverName="Austin"
      onopen={openDecision}
      oncurrent={openCurrent}
    />
  </div>
</Story>

<Story name="Removed">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      circleName="Product"
      circleEmoji="✨"
      circleHref="#product"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      content={decisionContent}
      {createdAt}
      status="removed"
      replyCount={50}
      contributors={[{ id: "austin", name: "Austin Powers" }]}
      onopen={openDecision}
    />
  </div>
</Story>

<Story name="Missing optional data">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      status="current"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      {createdAt}
      onopen={openDecision}
    />
  </div>
</Story>

<Story name="Long content">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      status="current"
      circleName="Product"
      circleEmoji="✨"
      circleHref="#product"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      content={longDecisionContent}
      {createdAt}
      replyCount={1}
      contributors={[{ id: "austin", name: "Austin Powers" }]}
      onopen={openDecision}
    />
  </div>
</Story>

<Story name="Superseded without date">
  <div
    class="w-[440px] max-w-full rounded-xl border bg-primary-foreground text-foreground shadow-lg"
  >
    <DecisionMentionCard
      status="superseded"
      circleName="Product"
      circleEmoji="✨"
      parentTitle="Planning discussion"
      title="Keep the weekly planning ritual"
      content={decisionContent}
      {createdAt}
      replyCount={50}
      contributors={[{ id: "austin", name: "Austin Powers" }]}
      onopen={openDecision}
      oncurrent={openCurrent}
    />
  </div>
</Story>
