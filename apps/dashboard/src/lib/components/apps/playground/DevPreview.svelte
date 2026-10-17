<script lang="ts">
  import type { IntegrationBlockPreview } from "@reintersect/backend/client";
  import type { IntegrationBlockAttrs } from "@reintersect/tiptap/isomorphic";
  import type { PlaygroundFailure } from "./playgroundFailures";
  import SquareDashed from "@lucide/svelte/icons/square-dashed";
  import Unplug from "@lucide/svelte/icons/unplug";
  import { m } from "@reintersect/copy/messages";
  import { syncShimmerPhase } from "@reintersect/ui";
  import { formatAppTime } from "$lib/components/ui/settings/parts/apps/appLabels";
  import DevAlert from "./DevAlert.svelte";
  import DevBlockModes from "./DevBlockModes.svelte";
  import DevCommand from "./DevCommand.svelte";
  import DevIssues from "./DevIssues.svelte";

  interface Props {
    attrs: IntegrationBlockAttrs | undefined;
    data: IntegrationBlockPreview | undefined;
    failure: PlaygroundFailure | undefined;
    rendering: boolean;
    waiting: boolean;
    renderedAt: number;
  }

  const { attrs, data, failure, rendering, waiting, renderedAt }: Props = $props();

  const headingId = $props.id();

  const refreshing = $derived(rendering && !waiting);
</script>

{#snippet status()}
  <p class="flex min-w-0 items-center text-xs text-muted-foreground" role="status">
    {#if refreshing}
      <span class="shimmer" {@attach syncShimmerPhase}>{m.apps_playground_rendering()}</span>
    {:else if data && !failure}
      <span class="tabular-nums">
        {m.apps_playground_rendered_at({ time: formatAppTime(renderedAt) })}
      </span>
    {/if}
  </p>
{/snippet}

<section class="flex min-w-0 flex-col" aria-labelledby={headingId}>
  <h3 id={headingId} class="sr-only">{m.apps_playground_preview_heading()}</h3>
  {#if attrs && data && !failure}
    <DevBlockModes {attrs} preview={data} {status} />
  {:else}
    <div
      class={[
        "mb-3 min-h-8 items-center justify-end",
        refreshing ? "flex" : "hidden @3xl/playground:flex",
      ]}
    >
      {@render status()}
    </div>
    {#if failure?._tag === "Render"}
      <DevIssues title={m.apps_playground_render_invalid()} issues={[failure.issue]} />
    {:else if failure?._tag === "Offline"}
      <DevAlert icon={Unplug} title={m.apps_playground_render_offline_title()}>
        <p class="text-pretty text-[13px] text-muted-foreground">
          {m.apps_playground_render_offline_body()}
        </p>
        <div class="max-w-xs">
          <DevCommand />
        </div>
      </DevAlert>
    {:else if failure?._tag === "Line"}
      <DevAlert title={failure.line} />
    {:else}
      <div
        class="flex min-h-56 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center"
      >
        {#if waiting}
          <p class="shimmer text-pretty text-[13px]" {@attach syncShimmerPhase}>
            {m.apps_playground_rendering()}
          </p>
        {:else}
          <SquareDashed class="size-5 text-muted-foreground" aria-hidden="true" />
          <p class="max-w-64 text-pretty text-[13px] text-muted-foreground">
            {failure?._tag === "Props" ? m.apps_playground_props_fix() : m.apps_playground_props_needed()}
          </p>
        {/if}
      </div>
    {/if}
  {/if}
</section>
