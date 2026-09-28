<script lang="ts">
  import type { SlackImportPersonRow } from "$lib/components/slackImport/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, FacehashAvatar } from "@reintersect/ui";
  import { Array } from "effect";
  import PersonIdentity from "./PersonIdentity.svelte";
  import { PERSON_OUTCOME_LABELS, personEmail, personOutcome } from "./personStatus";

  interface Props {
    people: readonly SlackImportPersonRow[];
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
        ? m.slack_import_people_review_invited({ count: invitedCount })
        : m.slack_import_people_review_none();
    if (hereCount === 0) return invited;

    return `${invited} ${m.slack_import_people_summary_here({ count: hereCount })}`;
  });
</script>

<div class="overflow-hidden rounded-xl border border-border/70">
  <ul
    class="max-h-[min(60vh,30rem)] divide-y divide-border/50 overflow-y-auto overscroll-contain"
    aria-label={m.slack_import_people_list_label()}
  >
    {#each entries as { person, email, outcome } (person.id)}
      <li
        class="flex h-12 items-center gap-3 px-3 text-[13px] [contain-intrinsic-size:auto_48px] [content-visibility:auto] sm:px-4"
      >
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
      </li>
    {/each}
  </ul>
</div>

<p class="mt-3 text-[13px] text-muted-foreground tabular-nums">{summary}</p>
