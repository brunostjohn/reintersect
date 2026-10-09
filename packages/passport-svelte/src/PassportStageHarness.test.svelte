<script lang="ts">
  import type { PassportCapture, PassportScene, PassportVariant, StoryMode } from "./types";
  import { Tooltip } from "@reintersect/ui";
  import PassportStage from "./PassportStage.svelte";

  interface Props {
    scene: PassportScene;
    variant: PassportVariant;
    capture?: PassportCapture;
    showPeople?: boolean;
    initialMode?: StoryMode;
  }

  const { scene, variant, capture, showPeople, initialMode = "map" }: Props = $props();
</script>

<Tooltip.Provider>
  <PassportStage
    {scene}
    {variant}
    {capture}
    {showPeople}
    {initialMode}
    source="direct"
    theme="dark"
    reducedMotion
    onClose={() => undefined}
  />
</Tooltip.Provider>
