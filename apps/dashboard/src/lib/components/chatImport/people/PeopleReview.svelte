<script lang="ts">
  import type { ChatImportPersonRow } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { Array } from "effect";
  import PeopleVirtualList from "$lib/components/chatImport/discord/people/PeopleVirtualList.svelte";
  import PersonIdentity from "./PersonIdentity.svelte";
  import { PERSON_OUTCOME_LABELS, personEmail, personOutcome } from "./personStatus";

  interface Props {
    people: readonly ChatImportPersonRow[];
  }

  const { people }: Props = $props();

  const entries = $derived(
    Array.map(people, (person) => ({
      person,
      email: personEmail(person),
      outcome: personOutcome(person),
    })),
  );
  const invitedCount = $derived(
    Array.filter(entries, (entry) => entry.outcome === "invited").length,
  );
  const hereCount = $derived(
    Array.filter(entries, (entry) => entry.outcome === "alreadyHere").length,
  );
  const summary = $derived.by(() => {
    const invited =
      invitedCount > 0
        ? m.chat_import_people_review_invited({ count: invitedCount })
        : m.chat_import_people_review_none();
    if (hereCount === 0) return invited;

    return `${invited} ${m.chat_import_people_summary_here({ count: hereCount })}`;
  });
</script>

<div class="overflow-hidden rounded-xl border border-border/70">
  <PeopleVirtualList
    rows={entries}
    keyOf={(entry) => entry.person.id}
    label={m.chat_import_people_list_label()}
  >
    {#snippet row({ person, email, outcome })}
      <div class="flex h-full items-center gap-3 px-3 text-[13px] sm:px-4">
        <FacehashAvatar
          id={person.id}
          name={person.displayName}
          imageUrl={person.avatarUrl}
          class="size-7 shrink-0 rounded-full"
        />

        <span class="flex min-w-0 flex-1 flex-col leading-4">
          <PersonIdentity {person} {email} />
        </span>

        <span
          class={cn(
            "shrink-0 text-right",
            outcome === "invited" ? "text-foreground" : "text-muted-foreground",
          )}
        >
          {PERSON_OUTCOME_LABELS[outcome]}
        </span>
      </div>
    {/snippet}
  </PeopleVirtualList>
</div>

<p class="mt-3 text-[13px] text-muted-foreground tabular-nums">{summary}</p>
