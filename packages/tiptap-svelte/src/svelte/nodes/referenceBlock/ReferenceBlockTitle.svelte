<script lang="ts">
  interface Props {
    title: string;
    href?: string;
    inset?: boolean;
  }

  const { title, href, inset = true }: Props = $props();

  const TEXT_CLASS = $derived(
    `${inset ? "mx-4 " : ""}line-clamp-2 text-[15px] font-medium leading-[1.3] text-foreground`,
  );
</script>

{#if href}
  <a
    {href}
    target="_blank"
    rel="noopener noreferrer"
    class="{TEXT_CLASS} rounded-md no-underline after:absolute after:inset-0 after:content-[''] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
  >
    {title}
  </a>
{:else}
  <span class={TEXT_CLASS}>{title}</span>
{/if}
