<script lang="ts">
  import type { PersonMergeView } from "./types";
  import ExternalPersonAvatar from "@reintersect/connect-svelte/components/ExternalPersonAvatar";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";
  import { PERSON_CARD_GHOST_CLASS } from "./personCardStyles";

  interface Props {
    personId: string;
    merges: ReadonlyArray<PersonMergeView>;
  }

  const { personId, merges }: Props = $props();

  const merge = useZeroMutation(() => ({
    mutator: mutators.people.merge,
    errorMessage: m.people_card_merge_failed(),
  }));
  const dismiss = useZeroMutation(() => ({
    mutator: mutators.people.dismissMerge,
    errorMessage: m.people_card_not_them_failed(),
  }));
</script>

<ul class="flex flex-col" data-person-card-merges="">
  {#each merges as suggestion (suggestion.id)}
    <li class="flex min-w-0 items-start gap-2" data-person-card-merge={suggestion.id}>
      <span class="flex h-5 shrink-0 items-center">
        <ExternalPersonAvatar
          id={suggestion.otherPersonId}
          name={suggestion.otherName}
          sizes="16px"
          class="size-4"
        />
      </span>
      <div class="flex min-w-0 flex-1 flex-col">
        <p class="line-clamp-2 text-[13px] leading-5 text-foreground [overflow-wrap:anywhere]">
          {m.people_card_merge_suggestion({ name: suggestion.otherName })}
        </p>
        <div class="-ml-2 flex items-center">
          <button
            type="button"
            class={cn(PERSON_CARD_GHOST_CLASS, "text-foreground")}
            onclick={() =>
              void merge.mutate({ sourceId: personId, targetId: suggestion.otherPersonId })}
          >
            {m.people_card_merge()}
          </button>
          <button
            type="button"
            class={cn(PERSON_CARD_GHOST_CLASS, "text-muted-foreground")}
            onclick={() => void dismiss.mutate({ id: suggestion.id })}
          >
            {m.people_card_not_them()}
          </button>
        </div>
      </div>
    </li>
  {/each}
</ul>
