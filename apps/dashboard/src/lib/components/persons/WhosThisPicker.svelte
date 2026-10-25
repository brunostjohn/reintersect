<script module lang="ts">
  const PICKER_GROUP_MAX = 25;
</script>

<script lang="ts">
  import type { NewPerson } from "@reintersect/effect/schema";
  import type { PersonChoice } from "@reintersect/zero/mutations";
  import type { WhosThisAction, WhosThisCandidate, WhosThisScope } from "./types";
  import UserPlus from "@lucide/svelte/icons/user-plus";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import {
    COMPACT_MENU_CONTENT_CLASS,
    Command,
    cn,
    Drawer,
    IsPhone,
    Popover,
  } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { Array } from "effect";
  import { toast } from "svelte-sonner";
  import { MemberHover } from "$lib/components/identity/memberHover.svelte";
  import { useZeroMutation } from "$lib/components/zero";
  import PersonCardPeek from "./PersonCardPeek.svelte";
  import PersonFace from "./PersonFace.svelte";
  import { isVoiceAlreadyNamed } from "./voiceLabelErrors";
  import WhosThisNewPerson from "./WhosThisNewPerson.svelte";
  import { matchesCandidate, useWhosThisCandidates } from "./whosThisCandidates.svelte";

  interface Props {
    open: boolean;
    anchor: HTMLElement | null;
    audience: WhosThisScope;
    action: WhosThisAction | null;
    namedAs?: WhosThisCandidate | null;
    onclose: () => void;
  }

  const { open, anchor, audience, action, namedAs = null, onclose }: Props = $props();

  const isPhone = new IsPhone();
  const candidates = useWhosThisCandidates(() => (open ? audience : undefined));
  const peek = new MemberHover();

  let query = $state("");
  let creating = $state(false);
  let problem = $state<string | null>(null);
  let peeked = $state.raw<WhosThisCandidate | null>(null);

  const lifetime = new AbortController();

  $effect(() => () => lifetime.abort());

  const report = (message: string) => {
    if (open && !lifetime.signal.aborted) problem = message;
    else toast.error(message);
  };

  const label = useZeroMutation(() => ({
    mutator: mutators.voice.labelSpeaker,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: () => onclose(),
    onError: ({ error }) =>
      report(
        isVoiceAlreadyNamed(error) ? m.voice_memos_already_named() : m.voice_memos_label_failed(),
      ),
  }));
  const relabel = useZeroMutation(() => ({
    mutator: mutators.voice.relabelSpeaker,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: () => onclose(),
    onError: () => report(m.voice_memos_label_failed()),
  }));
  const merge = useZeroMutation(() => ({
    mutator: mutators.people.merge,
    settlement: "authoritative",
    notifyError: false,
    onSuccess: () => onclose(),
    onError: () => report(m.voice_memos_merge_failed()),
  }));

  const pending = $derived(label.isPending || relabel.isPending || merge.isPending);
  const namedMeanwhile = $derived(action?.kind === "label" && !pending ? namedAs : null);
  const merging = $derived(action?.kind === "merge");
  const title = $derived.by(() => {
    if (action?.kind === "merge") return m.voice_memos_merge_title({ name: action.name });
    if (action === null || action.number === null) return m.voice_memos_whos_this();

    return m.voice_memos_whos_voice({ number: action.number });
  });
  const offered = (person: WhosThisCandidate) =>
    matchesCandidate(person, query) &&
    (action?.kind !== "merge" || person.personId !== action.personId);
  const matchedMembers = $derived(Array.filter(candidates.members, offered));
  const matchedExternals = $derived(Array.filter(candidates.externals, offered));
  const members = $derived(Array.take(matchedMembers, PICKER_GROUP_MAX));
  const externals = $derived(Array.take(matchedExternals, PICKER_GROUP_MAX));
  const capped = $derived(
    matchedMembers.length > members.length || matchedExternals.length > externals.length,
  );

  const write = (person: PersonChoice) => {
    if (action === null || action.kind === "merge" || pending) return;

    problem = null;
    void (action.kind === "label" ? label : relabel).mutate({ target: action.target, person });
  };

  const pick = (personId: string) => {
    if (action?.kind !== "merge") return write({ personId });
    if (pending) return;

    problem = null;
    void merge.mutate({ sourceId: action.personId, targetId: personId });
  };

  const create = (person: NewPerson) => write({ newPerson: { id: createId(), ...person } });

  const peekEnter = (person: WhosThisCandidate, event: PointerEvent) => {
    if (isPhone.current || !(event.currentTarget instanceof HTMLElement)) return;

    peek.anchor = event.currentTarget;
    peeked = person;
    peek.enter(event);
  };

  const setOpen = (next: boolean) => {
    if (next) return;

    peek.dismiss();
    creating = false;
    query = "";
    problem = null;
    onclose();
  };
</script>

{#snippet option(person: WhosThisCandidate)}
  <Command.Item
    value={person.personId}
    onSelect={() => pick(person.personId)}
    onpointerenter={person.memberId === null ? (event) => peekEnter(person, event) : undefined}
    onpointerleave={person.memberId === null ? peek.leave : undefined}
    class="gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-11"
  >
    <PersonFace {person} sizes="20px" class="size-5 shrink-0" />
    <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">{person.name}</span>
    {#if person.detail}
      <span class="max-w-28 shrink-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {person.detail}
      </span>
    {/if}
  </Command.Item>
{/snippet}

{#snippet body()}
  {#if namedMeanwhile}
    <div class="flex items-center gap-2 px-3 py-2.5" role="status" data-whos-this-named="">
      <PersonFace person={namedMeanwhile} sizes="20px" class="size-5 shrink-0" />
      <p class="min-w-0 flex-1 text-[13px] leading-5 text-foreground [overflow-wrap:anywhere]">
        {m.voice_memos_named_meanwhile({ name: namedMeanwhile.name })}
      </p>
    </div>
  {:else if creating}
    <WhosThisNewPerson
      initialName={query}
      {pending}
      {problem}
      onsave={create}
      onback={() => (creating = false)}
    />
  {:else}
    <Command.Root label={title} shouldFilter={false} class="bg-transparent text-primary">
      <Command.Input
        bind:value={query}
        placeholder={m.voice_memos_picker_search()}
        class="h-10 md:text-[13px]"
      />
      <Command.List
        class="max-h-72 p-1 max-md:max-h-[55dvh]"
        aria-busy={pending || candidates.loading}
      >
        {#if candidates.loading}
          <span class="sr-only" role="status">{m.common_status_loading()}</span>
        {:else}
          {#if members.length > 0}
            <Command.Group heading={m.voice_memos_picker_members()} class="p-0">
              {#each members as person (person.personId)}
                {@render option(person)}
              {/each}
            </Command.Group>
          {/if}
          {#if externals.length > 0}
            <Command.Group heading={m.voice_memos_picker_externals()} class="p-0">
              {#each externals as person (person.personId)}
                {@render option(person)}
              {/each}
            </Command.Group>
          {/if}
          {#if members.length + externals.length === 0 && (merging || query.trim())}
            <p class="px-2 py-1.5 text-[13px] text-muted-foreground">
              {m.voice_memos_picker_empty()}
            </p>
          {/if}
          {#if capped}
            <p class="px-2 py-1.5 text-xs text-muted-foreground" data-whos-this-capped="">
              {m.voice_memos_picker_more()}
            </p>
          {/if}
          {#if !merging}
            <Command.Item
              value="new-person"
              onSelect={() => (creating = true)}
              class="gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-11"
            >
              <span class="grid size-5 shrink-0 place-items-center text-muted-foreground">
                <UserPlus class="size-3.5" />
              </span>
              <span class="min-w-0 flex-1">{m.voice_memos_new_person()}</span>
            </Command.Item>
          {/if}
        {/if}
      </Command.List>
    </Command.Root>
    {#if problem}
      <p class="border-t border-border/60 px-3 py-2 text-xs text-muted-foreground" role="alert">
        {problem}
      </p>
    {/if}
  {/if}
{/snippet}

{#if isPhone.current}
  <Drawer.Root bind:open={() => open, setOpen}>
    <Drawer.Content class="max-h-[85dvh]">
      <Drawer.Title class="px-4 pt-3 pb-1 text-[13px] font-medium">{title}</Drawer.Title>
      <div class="min-h-0 px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">{@render body()}</div>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Popover.Root bind:open={() => open, setOpen}>
    <Popover.Content
      customAnchor={anchor}
      align="start"
      collisionPadding={8}
      role="dialog"
      aria-label={title}
      class={cn(COMPACT_MENU_CONTENT_CLASS, "w-72 p-0")}
    >
      {@render body()}
    </Popover.Content>
  </Popover.Root>
{/if}

{#if peeked !== null && peek.mounted && open && !isPhone.current}
  <PersonCardPeek personId={peeked.personId} name={peeked.name} hover={peek} />
{/if}
