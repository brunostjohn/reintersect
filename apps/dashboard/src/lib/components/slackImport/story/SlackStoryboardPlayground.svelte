<script lang="ts">
  import type { SlackStage } from "$lib/story/fakeBackend";
  import SlackStoryboardFramePlayground from "./SlackStoryboardFramePlayground.svelte";

  const FRAMES: ReadonlyArray<{ readonly stage: SlackStage | "archive"; readonly label: string }> =
    [
      { stage: "connect", label: "1. Connect" },
      { stage: "circles", label: "2. Circles, proposal ready" },
      { stage: "people", label: "3. People" },
      { stage: "announce", label: "4. Announce" },
      { stage: "extras", label: "5. Extras" },
      { stage: "export", label: "6. History" },
      { stage: "importing", label: "7. Home, importing" },
      { stage: "done", label: "8. Home, done" },
      { stage: "archive", label: "9. Circle archive" },
    ];
</script>

<div class="flex flex-wrap gap-6 bg-muted/20 p-6 text-foreground">
  {#each FRAMES as frame (frame.stage)}
    <SlackStoryboardFramePlayground stage={frame.stage} label={frame.label} />
  {/each}
</div>
