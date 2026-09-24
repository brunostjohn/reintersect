<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import MessageFeedbackPlayground from "./MessageFeedbackPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Message Feedback",
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
  const RECORDED_REASON = "It answered a question I did not ask.";
</script>

<Story name="Unrated">
  <MessageFeedbackPlayground />
</Story>

<Story name="Liked">
  <MessageFeedbackPlayground feedback={{ id: "feedback-1", rating: "Up", reason: null }} />
</Story>

<Story name="Reason popover">
  <MessageFeedbackPlayground open />
</Story>

<Story name="Reason popover with a saved reason">
  <MessageFeedbackPlayground
    open
    feedback={{ id: "feedback-1", rating: "Down", reason: RECORDED_REASON }}
  />
</Story>

<Story name="Recorded dislike">
  <MessageFeedbackPlayground
    feedback={{ id: "feedback-1", rating: "Down", reason: RECORDED_REASON }}
  />
</Story>

<Story name="Reason drawer" globals={phoneViewport}>
  <MessageFeedbackPlayground open />
</Story>
