<script lang="ts">
  import type { CirclePaneContent } from "./types";
  import ConversationPaneLayout from "./ConversationPaneLayout.svelte";

  let content = $state<CirclePaneContent>();
  let instant = $state(false);

  export const open = (postId: string) => {
    instant = false;
    content = { kind: "conversation", postId };
  };
  export const restore = (postId: string) => {
    instant = true;
    content = { kind: "conversation", postId };
  };
  export const hide = () => {
    instant = true;
    content = undefined;
  };
  export const openAbout = () => {
    content = { kind: "about" };
  };
  export const close = () => {
    content = undefined;
  };
</script>

<ConversationPaneLayout {content} {instant} onclose={close}>
  <div data-test-chat=""></div>

  {#snippet pane(placement, shown)}
    <div
      data-test-pane={placement}
      data-test-post={shown.kind === "conversation" ? shown.postId : undefined}
      data-test-about={shown.kind === "about" ? "" : undefined}
    ></div>
  {/snippet}
</ConversationPaneLayout>
