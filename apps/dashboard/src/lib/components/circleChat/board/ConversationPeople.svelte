<script module lang="ts">
  const NAME_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });
</script>

<script lang="ts">
  import type { ChatAuthor } from "$lib/components/circleChat/types";
  import { cn } from "@reintersect/ui/utils";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";

  interface Props {
    people: ReadonlyArray<ChatAuthor>;
    max?: number;
    label?: string;
    class?: string;
  }

  const { people, max = 3, label, class: className }: Props = $props();

  const shown = $derived(people.slice(0, max));
  const names = $derived(NAME_LIST.format(people.map(({ name }) => name)));
</script>

{#if people.length > 0}
  <span
    role="img"
    aria-label={label ?? names}
    title={names}
    class={cn("flex shrink-0 items-center", className)}
    data-conversation-people=""
  >
    <FaceStack
      faces={shown}
      key={(person) => person.actorId}
      overflow={people.length - shown.length}
    >
      {#snippet face(person)}
        <ActorAvatar identity={person.identity} sizes="16px" class="size-full" />
      {/snippet}
    </FaceStack>
  </span>
{/if}
