<script lang="ts">
  import { type DiffsThemeNames, preloadHighlighter, type SupportedLanguages } from "@pierre/diffs";
  import AgentDiffBlock from "$lib/components/agents/parts/AgentDiffBlock.svelte";
  import { useIdleArmed } from "$lib/hooks";
  import { claimDiffsWarmup } from "./diffsPrefetch";

  const WARM_PATH = "warm.ts";
  const WARM_PATCH = "--- a/warm.ts\n+++ b/warm.ts\n@@ -0,0 +1 @@\n+const warm = 0;\n";
  const WARM_THEMES: DiffsThemeNames[] = ["pierre-dark", "pierre-light"];
  const WARM_LANGS: SupportedLanguages[] = ["typescript", "tsx", "svelte", "json", "markdown"];

  const idle = useIdleArmed();

  let warming = $state(false);
  let done = $state(false);

  $effect(() => {
    if (!(idle.current && claimDiffsWarmup())) return;

    warming = true;

    void preloadHighlighter({ themes: WARM_THEMES, langs: WARM_LANGS })
      .catch(() => undefined)
      .then(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            done = true;
          });
        });
      });
  });
</script>

{#if warming && !done}
  <div aria-hidden="true" inert class="invisible pointer-events-none fixed top-0 left-0 w-[40rem]">
    <AgentDiffBlock patch={WARM_PATCH} path={WARM_PATH} />
  </div>
{/if}
