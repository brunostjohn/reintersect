<script lang="ts">
  import type { SlackStage } from "$lib/story/fakeBackend";
  import SlackStoryboardFramePlayground from "./SlackStoryboardFramePlayground.svelte";

  const FRAMES: ReadonlyArray<{ readonly stage: SlackStage | "archive"; readonly label: string }> =
    [
      { stage: "connect", label: "1. Connect" },
      { stage: "circles", label: "2. Circles, proposal ready" },
      { stage: "partners", label: "3. Partners" },
      { stage: "people", label: "4. People" },
      { stage: "announce", label: "5. Announce" },
      { stage: "extras", label: "6. Extras" },
      { stage: "export", label: "7. History" },
      { stage: "importing", label: "8. Home, importing" },
      { stage: "done", label: "9. Home, done" },
      { stage: "archive", label: "10. Circle archive" },
    ];
</script>

<div class="flex flex-wrap gap-6 bg-muted/20 p-6 text-foreground">
  {#each FRAMES as frame (frame.stage)}
    <SlackStoryboardFramePlayground stage={frame.stage} label={frame.label} />
  {/each}
</div>
