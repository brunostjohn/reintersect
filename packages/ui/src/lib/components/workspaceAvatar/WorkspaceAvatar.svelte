<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";

  interface Props {
    id: string;
    name: string;
    src?: string;
    srcset?: string;
  }

  const { id, name, src, srcset }: Props = $props();

  let failed = $state(false);

  const background = $derived(getColor(DEFAULT_COLORS, stringHash(id) % DEFAULT_COLORS.length));
  const initials = $derived(name.slice(0, 2).toUpperCase());
</script>

{#if src && !failed}
  <img
    {src}
    {srcset}
    sizes="16px"
    alt=""
    class="size-4 shrink-0 rounded-[4px] object-cover ring-1 ring-black/10 dark:ring-white/15"
    onerror={() => (failed = true)}
  >
{:else}
  <span
    aria-hidden="true"
    class="flex size-4 shrink-0 items-center justify-center rounded-[4px] text-[7px] font-semibold leading-none text-white ring-1 ring-black/10 dark:ring-white/15"
    style="background-color: {background}"
  >
    {initials}
  </span>
{/if}
