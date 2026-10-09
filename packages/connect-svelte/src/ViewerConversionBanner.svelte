<script lang="ts">
  import type { ViewerStartForm, ViewerStartLink } from "./types";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    workspace: string;
    start: ViewerStartForm | ViewerStartLink;
    class?: string;
  }

  const { workspace, start, class: className }: Props = $props();

  const AGENT_NOUN_PLURAL = "agents"; // i18n-ignore: the default agent noun, a link reader has no preference
  const ACTION_CLASS =
    "mt-1.5 flex items-center gap-3 @xl:col-start-2 @xl:row-span-2 @xl:row-start-1 @xl:mt-0 @xl:flex-row-reverse";

  const freeId = $props.id();

  const story = $derived(
    m.connect_viewer_banner_story({ workspace, nounPlural: AGENT_NOUN_PLURAL }),
  );
</script>

{#snippet action(link?: ViewerStartLink)}
  <Button
    type="submit"
    href={link?.href}
    onclick={link?.onclick}
    size="sm"
    class="relative shrink-0 bg-brand-600 text-white after:absolute after:-inset-1 hover:bg-brand-700"
    aria-label={m.connect_viewer_cta()}
    aria-describedby={freeId}
    data-testid="connect-viewer-cta"
  >
    {m.connect_viewer_banner_action()}
  </Button>
  <p id={freeId} class="text-xs text-muted-foreground">{m.connect_viewer_banner_free()}</p>
{/snippet}

<div
  class={cn("@container w-full rounded-lg border border-border bg-muted/30", className)}
  data-testid="connect-viewer-conversion-banner"
>
  <div
    class="grid px-3 py-2.5 @xl:grid-cols-[minmax(0,1fr)_auto] @xl:items-center @xl:gap-x-4 @xl:py-3"
  >
    <p class="text-sm font-semibold leading-5 text-foreground">
      {m.connect_viewer_banner_title()}
    </p>
    <p class="text-pretty text-[13px] leading-[18px] text-muted-foreground">{story}</p>
    {#if "href" in start}
      <div class={ACTION_CLASS}>{@render action(start)}</div>
    {:else}
      <form method="POST" action={start.action} use:start.enhance class={ACTION_CLASS}>
        {@render action()}
      </form>
    {/if}
  </div>
</div>
