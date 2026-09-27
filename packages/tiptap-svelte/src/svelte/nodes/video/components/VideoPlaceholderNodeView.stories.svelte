<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import VideoPlaceholderNodeViewStoryHarness from "./VideoPlaceholderNodeViewStoryHarness.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Video Placeholder Node View",
    component: VideoPlaceholderNodeViewStoryHarness,
  });
</script>

<Story name="Creating" args={{ mode: "creating" }} />
<Story name="Uploading 42%" args={{ mode: "uploading" }} />
<Story name="Uploading portrait" args={{ mode: "uploading", aspectRatio: "9:16" }} />
<Story name="Uploading without preview" args={{ mode: "uploading", withPreview: false }} />
<Story name="Paused" args={{ mode: "paused" }} />
<Story name="Offline" args={{ mode: "offline" }} />
<Story name="Completing" args={{ mode: "completing" }} />
<Story name="Failed retryable" args={{ mode: "failed", failureCategory: "network" }} />
<Story name="Failed rejected" args={{ mode: "failed", failureCategory: "upload_rejected" }} />
<Story name="Pending file missing" args={{ mode: "missing" }} />
