<script lang="ts">
  import type { AppAccessQualifier, AppAccessTone } from "./types";
  import { cn } from "@reintersect/ui";

  interface Props {
    title: string;
    mono?: boolean;
    code?: string;
    note?: string;
    description?: string | null;
    qualifier?: AppAccessQualifier;
  }

  const { title, mono = false, code, note, description, qualifier }: Props = $props();

  const TONE_CLASSES = {
    muted: "border-border text-muted-foreground",
    destructive: "border-destructive/40 text-destructive",
    success: "border-success/40 text-success",
    warning: "border-warning/40 text-warning",
  } satisfies Record<AppAccessTone, string>;
</script>

<li class="flex items-center gap-3">
  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
    <p class="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <span
        class={cn(
          "min-w-0 text-[13px] leading-5",
          mono ? "translate-y-[0.07em] break-all font-mono text-xs" : "break-words font-medium",
        )}
      >
        {title}
      </span>
      {#if code}
        <code class="break-all font-mono text-[11px] leading-5 text-muted-foreground">{code}</code>
      {/if}
      {#if note}
        <span class="flex min-w-0 items-baseline gap-2 text-[13px] leading-5 text-muted-foreground">
          <span aria-hidden="true">·</span>
          {note}
        </span>
      {/if}
    </p>
    {#if description}
      <p class="text-pretty break-words text-xs text-muted-foreground">{description}</p>
    {/if}
  </div>
  {#if qualifier}
    {@const Icon = qualifier.icon}
    <span
      class={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2 text-[11px] font-medium leading-none",
        TONE_CLASSES[qualifier.tone],
      )}
    >
      <Icon class="size-3" aria-hidden="true" />
      {qualifier.label}
    </span>
  {/if}
</li>
