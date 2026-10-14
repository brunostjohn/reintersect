<script lang="ts">
  import type { CircleChatView } from "./types";
  import CircleViewPage from "./CircleViewPage.svelte";

  interface Props {
    initialView: CircleChatView;
  }

  const { initialView }: Props = $props();

  // svelte-ignore state_referenced_locally
  let view = $state(initialView);

  export const show = (next: CircleChatView) => {
    view = next;
  };
</script>

<CircleViewPage slug="launch" {view}>
  <p>view</p>
</CircleViewPage>
