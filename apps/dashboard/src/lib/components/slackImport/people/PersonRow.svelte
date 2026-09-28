<script lang="ts">
  import type { PeopleDraft, PersonEntry } from "./peopleDraft.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox, cn, FacehashAvatar } from "@reintersect/ui";
  import PersonIdentity from "./PersonIdentity.svelte";
  import { NOT_INVITED_LABEL, PERSON_STATUS_LABELS } from "./personStatus";

  interface Props {
    entry: PersonEntry;
    draft: PeopleDraft;
  }

  const { entry, draft }: Props = $props();

  const person = $derived(entry.person);
  const checkboxId = $derived(`slack-person-${person.id}`);
  const selected = $derived(draft.isSelected(person.id));
  const statusLabel = $derived(
    entry.status === "willInvite" && !selected
      ? NOT_INVITED_LABEL
      : PERSON_STATUS_LABELS[entry.status],
  );
</script>

<li
  class="flex h-12 items-center gap-3 px-3 text-[13px] [contain-intrinsic-size:auto_48px] [content-visibility:auto] sm:px-4"
>
  <span class="flex size-4 shrink-0 items-center justify-center">
    {#if entry.status !== "alreadyHere"}
      <Checkbox
        id={checkboxId}
        checked={selected}
        disabled={!entry.selectable}
        aria-label={m.slack_import_person_invite({ name: person.displayName })}
        onCheckedChange={() => draft.toggle(person.id)}
      />
    {/if}
  </span>

  <FacehashAvatar
    id={person.id}
    name={person.displayName}
    imageUrl={person.avatarUrl}
    class="size-7 shrink-0 rounded-full"
  />

  <!-- biome-ignore lint/a11y/noLabelWithoutControl: PersonIdentity renders the name as the label text -->
  <label
    for={entry.selectable ? checkboxId : undefined}
    class={cn("flex min-w-0 flex-1 flex-col leading-4", entry.selectable && "cursor-pointer")}
  >
    <PersonIdentity {person} email={entry.email} />
  </label>

  <span class="shrink-0 text-right text-muted-foreground">{statusLabel}</span>
</li>
