<script lang="ts">
  import { ContextMenu } from "@reintersect/ui";
  import { useDebounce } from "runed";
  import { parseDate } from "chrono-node";

  interface Props {
    onParsed?: (date: Date | null) => void;
  }

  const { onParsed }: Props = $props();

  let inputValue = $state("");

  const isEmpty = $derived(inputValue.trim() === "");
  export const getEmpty = () => isEmpty;

  const parse = (input: string) => {
    const result = parseDate(input, new Date(), { forwardDate: true });
    onParsed?.(result);
  };

  const parseDebounced = useDebounce(parse, 50);
</script>

<div>
  <input
    type="text"
    bind:value={inputValue}
    class="w-full bg-transparent px-2 py-1.5 text-sm outline-none ring-0 placeholder:text-sm placeholder:text-muted-foreground"
    placeholder="Try: 4 pm, 2 days, in 5 weeks..."
    onkeydown={(e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Escape") return;
      e.stopPropagation();
    }}
    oninput={(e) => {
      e.preventDefault();
      e.stopPropagation();
      parseDebounced((e.target as HTMLInputElement).value);
    }}
  />
</div>
<ContextMenu.Separator />
