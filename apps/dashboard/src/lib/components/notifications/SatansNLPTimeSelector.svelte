<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { ContextMenu } from "@reintersect/ui";
  import { parseDate } from "chrono-node";
  import { useDebounce } from "runed";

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
    placeholder={m.notifications_snooze_time_placeholder()}
    onkeydown={(e) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "Escape") return;
      e.stopPropagation();
    }}
    oninput={(e) => {
      e.preventDefault();
      e.stopPropagation();
      parseDebounced((e.target as HTMLInputElement).value);
    }}
  >
</div>
<ContextMenu.Separator />
