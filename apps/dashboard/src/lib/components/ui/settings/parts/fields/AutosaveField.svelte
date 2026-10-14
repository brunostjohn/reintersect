<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";
  import { cn, Input } from "@reintersect/ui";
  import { useDebounce, watch } from "runed";
  import { untrack } from "svelte";

  interface Props {
    id: string;
    label: string;
    value: string;
    hint?: string;
    placeholder?: string;
    autocomplete?: HTMLInputAttributes["autocomplete"];
    failure?: string;
    validate?: (value: string) => string | undefined;
    onsave: (value: string) => void;
    sharedLine?: boolean;
    class?: string;
  }

  const {
    id,
    label,
    value,
    hint,
    placeholder,
    autocomplete,
    failure,
    validate,
    onsave,
    sharedLine = false,
    class: className,
  }: Props = $props();

  const SAVE_DEBOUNCE_MS = 500;

  let draft = $state(untrack(() => value));
  let focused = $state(false);
  let invalid = $state<string>();
  let saved = untrack(() => value);

  const message = $derived(invalid ?? failure);
  const lineId = $derived(`${id}-line`);

  const commit = useDebounce(() => {
    const next = draft.trim();
    const problem = validate?.(next);

    invalid = problem;
    if (problem !== undefined || next === saved) return;

    saved = next;
    onsave(next);
  }, SAVE_DEBOUNCE_MS);

  watch(
    () => value,
    (next) => {
      saved = next;
      if (!focused) draft = next;
    },
    { lazy: true },
  );
</script>

<div class={cn("min-w-0", className)}>
  <label for={id} class="block text-sm font-medium">{label}</label>
  <Input
    {id}
    bind:value={draft}
    {placeholder}
    {autocomplete}
    spellcheck={false}
    aria-invalid={message !== undefined || undefined}
    aria-describedby={message || hint ? lineId : undefined}
    class="mt-1.5 h-9 rounded-md bg-transparent px-3 text-base md:text-[13px]"
    oninput={() => void commit()}
    onfocus={() => {
      focused = true;
    }}
    onblur={() => {
      focused = false;
      void commit();
    }}
  />
  {#if !sharedLine || message}
    <p
      id={lineId}
      class={cn(
        "min-h-6 pt-1 text-pretty text-[13px] leading-5",
        message ? "text-destructive" : "text-muted-foreground",
      )}
      role={message ? "alert" : undefined}
    >
      {message ?? hint ?? ""}
    </p>
  {/if}
</div>
