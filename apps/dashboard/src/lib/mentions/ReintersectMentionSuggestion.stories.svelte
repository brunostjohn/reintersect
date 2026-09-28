<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ReintersectMentionStoryHost from "./ReintersectMentionStoryHost.svelte";

  const { Story } = defineMeta({
    title: "Mentions/Reintersect Suggestion",
    component: ReintersectMentionStoryHost,
  });
</script>

<Story name="Model loading" args={{ modelState: "loading" }} />
<Story name="Model query error" args={{ modelState: "error" }} />
<Story name="No model connected" args={{ modelState: "none" }} />
<Story name="Model needs sign in" args={{ modelState: "stale" }} />
<Story name="Model connected" args={{ modelState: "connected" }} />
