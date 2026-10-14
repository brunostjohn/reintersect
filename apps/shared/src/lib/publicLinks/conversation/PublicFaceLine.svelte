<script lang="ts">
  import type { PublicChatCardWire } from "./statusText";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";

  interface Props {
    people: PublicChatCardWire["people"];
    limit?: number;
  }

  const { people, limit = 4 }: Props = $props();

  const viewer = useViewerContent();

  const shown = $derived(people.slice(0, limit));
  const more = $derived(people.length - shown.length);
</script>

<span class="flex shrink-0 items-center" data-testid="public-conversation-faces">
  {#each shown as person, index (person.id)}
    <span
      class={["flex rounded-full ring-2 ring-background", index > 0 && "-ml-1.5"]}
      title={person.name}
    >
      <FacehashAvatar
        id={person.id}
        name={person.name}
        imageUrl={viewer?.resolveUrl(person.avatarUrl) ?? person.avatarUrl}
        sizes="20px"
        class="size-5"
      />
    </span>
  {/each}
  {#if more > 0}
    <span class="ml-1.5 text-xs tabular-nums text-muted-foreground">+{more}</span>
  {/if}
</span>
