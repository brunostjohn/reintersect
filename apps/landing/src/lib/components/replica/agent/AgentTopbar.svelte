<script module lang="ts">
  const ICON_BUTTON_CLASS =
    "inline-flex size-8 shrink-0 items-center justify-center rounded-md p-0 text-muted-foreground";
  const MOBILE_ACTION_CLASS =
    "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-foreground";
</script>

<script lang="ts">
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import Icon from "$lib/components/Icon.svelte";

  interface Props {
    runId: string;
    title: string;
    compact: boolean;
  }

  const { runId, title, compact }: Props = $props();
</script>

{#if compact}
  <header class="relative flex h-14 shrink-0 items-center border-b bg-background px-3">
    <span class="inline-flex size-10 shrink-0 items-center justify-center rounded-full">
      <Icon id="panel-left" size={20} class="size-5" />
    </span>
    <div class="flex min-w-0 flex-1 items-center gap-1 pl-1">
      <div class="flex min-w-0 flex-1 items-center gap-2">
        <BlobatarAvatar id={runId} class="size-7 shrink-0" />
        <div class="min-w-0 truncate px-2 text-sm font-medium text-foreground">{title}</div>
      </div>
      <span class={MOBILE_ACTION_CLASS}><Icon id="ellipsis" size={20} class="size-5" /></span>
      <span class={MOBILE_ACTION_CLASS}><Icon id="panel-right" size={20} class="size-5" /></span>
    </div>
  </header>
{:else}
  <header
    class="relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-background px-3"
  >
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <div class="flex min-w-0 flex-initial items-center gap-2">
        <BlobatarAvatar id={runId} class="size-6 shrink-0" />
        <div class="flex min-w-0 text-sm font-medium leading-5 text-foreground">
          <span class="-mx-1.5 min-w-0 truncate rounded-md px-1.5 py-1 text-left">{title}</span>
        </div>
      </div>
      <div class="flex min-w-0 max-w-[40%] items-center gap-2">
        <span
          class="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-border/60 bg-background/60 px-3 py-1 text-xs text-muted-foreground backdrop-blur"
        >
          <Icon id="corner-up-left" size={12} class="size-3 shrink-0" />
          <span class="shrink-0">Started from</span>
          <span class="min-w-0 max-w-[220px] truncate">{title}</span>
        </span>
      </div>
    </div>

    <div class="flex shrink-0 items-center gap-1 pr-9">
      <span
        class="inline-flex h-8 items-center gap-1.5 rounded-md bg-muted/50 px-2.5 text-sm text-foreground"
      >
        <Icon id="share" size={16} class="size-4" />
        Share
      </span>
      <span class={ICON_BUTTON_CLASS}><Icon id="ellipsis" size={16} class="size-4" /></span>
    </div>

    <div class="absolute right-3 top-0 z-30 flex h-12 items-center">
      <span class={ICON_BUTTON_CLASS}><Icon id="panel-right" size={16} class="size-4" /></span>
    </div>
  </header>
{/if}
