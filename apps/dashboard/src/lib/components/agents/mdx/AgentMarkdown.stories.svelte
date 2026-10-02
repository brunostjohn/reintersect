<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "$lib/customEmoji";
  import AgentMarkdownStoryHarness from "./AgentMarkdownStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/MDX/Markdown",
    component: AgentMarkdownStoryHarness,
  });

  const REPLY =
    "The release went out :shipit: and the team is celebrating :party-parrot:.\n\nThe :launch_rocket: emoji is not set up here, so it stays as text, and `:shipit:` in code stays literal.";

  const STREAMING_REPLY =
    "Here is the retry helper so far:\n\n```ts\nexport const retryFetch = (url: string) =>\n  Effect.tryPromise(() => fetch(url)).pipe(\n    Effect.retry(Schedule.exponential";

  const BROKEN_IMAGES = STORY_CUSTOM_EMOJI.map((record) => ({
    ...record,
    src: "https://images.invalid/emoji.png",
  }));
</script>

<Story
  name="Loading"
  args={{
    content: REPLY,
    customEmoji: { ...makeStoryCustomEmojiAdapter([]), loading: true },
  }}
/>

<Story
  name="Error"
  args={{
    content: REPLY,
    customEmoji: makeStoryCustomEmojiAdapter(BROKEN_IMAGES),
  }}
/>

<Story name="Empty" args={{ content: REPLY, customEmoji: makeStoryCustomEmojiAdapter([]) }} />

<Story name="Populated" args={{ content: REPLY, customEmoji: makeStoryCustomEmojiAdapter() }} />

<Story
  name="Streaming code block"
  args={{
    content: STREAMING_REPLY,
    customEmoji: makeStoryCustomEmojiAdapter(),
    animation: { enabled: true, animateOnMount: true, type: "fade" },
    streaming: true,
  }}
/>
