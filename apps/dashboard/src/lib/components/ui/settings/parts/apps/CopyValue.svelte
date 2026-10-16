<script lang="ts">
  import { CopyButton } from "@reintersect/ui";

  interface Props {
    value: string;
    copyLabel: string;
    label?: string;
    secret?: boolean;
  }

  const { value, copyLabel, label, secret = false }: Props = $props();
</script>

<div class="min-w-0">
  {#if label}
    <p class="mb-1 text-[13px] text-muted-foreground">{label}</p>
  {/if}
  <div
    class="flex min-h-9 min-w-0 items-center gap-1 rounded-md border border-muted-foreground/15 bg-muted/40 py-0.5 pl-3 pr-0.5"
  >
    <code
      class="min-w-0 flex-1 font-mono text-[13px] {secret ? 'break-all py-1.5' : 'truncate'}"
      data-testid={secret ? "app-secret-value" : undefined}
      >{value}</code
    >
    <CopyButton.CopyButton
      text={value}
      tabindex={0}
      aria-label={copyLabel}
      class="size-8 shrink-0 text-muted-foreground hover:text-foreground"
    />
  </div>
</div>
