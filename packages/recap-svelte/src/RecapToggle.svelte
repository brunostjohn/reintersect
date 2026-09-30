<script lang="ts" generics="Value extends string">
  import { cn } from "@reintersect/ui/utils";

  interface Props {
    label: string;
    options: readonly { value: Value; label: string }[];
    value: Value;
    onChange: (value: Value) => void;
    class?: string;
  }

  const { label, options, value, onChange, class: className }: Props = $props();
</script>

<fieldset class={cn("flex w-fit min-w-0 shrink-0 gap-1 rounded-full bg-muted/50 p-1", className)}>
  <legend class="sr-only">{label}</legend>
  {#each options as option (option.value)}
    <button
      type="button"
      aria-pressed={value === option.value}
      class={cn(
        "flex h-8 items-center rounded-full px-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        value === option.value && "bg-background text-foreground ring-1 ring-border/70",
      )}
      onclick={() => onChange(option.value)}
    >
      {option.label}
    </button>
  {/each}
</fieldset>
