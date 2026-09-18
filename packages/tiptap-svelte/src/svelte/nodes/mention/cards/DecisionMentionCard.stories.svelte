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
</script>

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
