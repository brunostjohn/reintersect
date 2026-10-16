<script lang="ts" generics="T extends string">
  import type Cloud from "@lucide/svelte/icons/cloud";

  interface ChoiceOption {
    readonly value: T;
    readonly icon: typeof Cloud;
    readonly title: string;
    readonly description: string;
  }

  interface Props {
    legend: string;
    name: string;
    options: ReadonlyArray<ChoiceOption>;
    value: T;
    disabled?: boolean;
  }

  let { legend, name, options, value = $bindable(), disabled = false }: Props = $props();
</script>

<fieldset class="space-y-2" {disabled}>
  <legend class="mb-2 text-sm font-medium leading-none">{legend}</legend>
  <div class="grid gap-2 sm:grid-cols-2">
    {#each options as option (option.value)}
      <label
        class="flex cursor-pointer items-start gap-3 rounded-lg border border-muted-foreground/20 px-3 py-3 transition-colors has-[:checked]:border-foreground/40 has-[:checked]:bg-muted/40 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60"
      >
        <input
          type="radio"
          {name}
          class="sr-only"
          value={option.value}
          checked={value === option.value}
          onchange={() => (value = option.value)}
        >
        <span class="flex h-[1lh] shrink-0 items-center text-sm">
          <option.icon class="size-4 text-muted-foreground" aria-hidden="true" />
        </span>
        <span class="min-w-0">
          <span class="block text-sm font-medium">{option.title}</span>
          <span class="mt-px block text-[13px] text-muted-foreground">{option.description}</span>
        </span>
      </label>
    {/each}
  </div>
</fieldset>
