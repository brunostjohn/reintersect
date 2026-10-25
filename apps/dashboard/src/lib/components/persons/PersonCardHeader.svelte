<script lang="ts">
  import type { PersonCardHolds } from "./personCardHolds.svelte";
  import type { PersonCardPerson } from "./types";
  import PenLine from "@lucide/svelte/icons/pen-line";
  import { m } from "@reintersect/copy/messages";
  import { PersonNameSchema } from "@reintersect/effect/schema";
  import { mutators } from "@reintersect/zero";
  import { Option, Schema } from "effect";
  import { useZeroMutation } from "$lib/components/zero";
  import PersonFace from "./PersonFace.svelte";

  interface Props {
    person: PersonCardPerson;
    peek?: boolean;
    holds?: PersonCardHolds;
  }

  const { person, peek = false, holds }: Props = $props();

  const rename = useZeroMutation(() => ({
    mutator: mutators.people.rename,
    errorMessage: m.people_card_rename_failed(),
  }));

  const decodeName = Schema.decodeUnknownOption(PersonNameSchema);

  let editing = $state(false);
  let draft = $state("");

  const renamable = $derived(!peek && person.kind === "external");
  const subtitle = $derived.by(() => {
    if (person.kind === "member") return m.people_card_member();
    if (person.company === null) return m.people_card_external();

    return m.people_card_external_at({ company: person.company });
  });

  const setEditing = (next: boolean) => {
    editing = next;
    holds?.set("rename", next);
  };

  const begin = () => {
    draft = person.name;
    setEditing(true);
  };

  const commit = () => {
    if (!editing) return;

    setEditing(false);
    Option.match(
      Option.filter(decodeName(draft), (name) => name !== person.name),
      {
        onNone: () => undefined,
        onSome: (name) => void rename.mutate({ personId: person.personId, name }),
      },
    );
  };

  const onkeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
      return;
    }

    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();
    setEditing(false);
  };

  const focusOnMount = (node: HTMLInputElement) => {
    node.focus();
    node.select();
  };
</script>

<div class="flex min-w-0 items-center gap-3" data-person-card-header="">
  <PersonFace {person} sizes="40px" class="size-10 shrink-0" />

  <div class="min-w-0 flex-1">
    <div class="flex min-h-7 min-w-0 items-center">
      {#if editing}
        <input
          bind:value={draft}
          class="h-7 w-full min-w-0 rounded-md border border-input bg-background px-1.5 text-[15px] font-semibold leading-5 text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.people_card_name_label()}
          autocomplete="off"
          spellcheck="false"
          {onkeydown}
          onblur={commit}
          {@attach focusOnMount}
        >
      {:else if renamable}
        <button
          type="button"
          class="group -mx-1.5 flex min-h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={m.people_card_rename({ name: person.name })}
          onclick={begin}
          data-person-card-rename=""
        >
          <span
            class="min-w-0 text-[15px] font-semibold leading-5 text-foreground [overflow-wrap:anywhere]"
          >
            {person.name}
          </span>
          <PenLine
            class="size-3 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
            aria-hidden="true"
          />
        </button>
      {:else}
        <p
          class="min-w-0 py-1 text-[15px] font-semibold leading-5 text-foreground [overflow-wrap:anywhere]"
        >
          {person.name}
        </p>
      {/if}
    </div>
    <p
      class="text-xs leading-4 text-muted-foreground [overflow-wrap:anywhere]"
      data-person-card-subtitle=""
    >
      {subtitle}
    </p>
  </div>
</div>
