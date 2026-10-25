<script lang="ts">
  import type { PersonCardAudience, PersonWaitView } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Hourglass from "@lucide/svelte/icons/hourglass";
  import UserRound from "@lucide/svelte/icons/user-round";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { Dropdown } from "@reintersect/ui";
  import { cn } from "@reintersect/ui/utils";
  import { mutators } from "@reintersect/zero";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { useZeroMutation } from "$lib/components/zero";
  import PersonCardSurface from "./PersonCardSurface.svelte";

  interface Props {
    wait: PersonWaitView;
    audience?: PersonCardAudience;
    class?: string;
  }

  const { wait, audience = null, class: className }: Props = $props();

  const resolve = useZeroMutation(() => ({
    mutator: mutators.conversation.resolveExternalWait,
    errorMessage: m.people_wait_failed(),
  }));

  let trigger = $state<HTMLButtonElement | null>(null);
  let cardOpen = $state(false);
  let showCard = $state(false);

  const context = $derived({ audience, waits: [wait] });
  const menuLabel = $derived(
    wait.probable
      ? m.people_wait_menu_label_probably({ name: wait.name })
      : m.people_wait_menu_label({ name: wait.name }),
  );

  const handOff = (event: Event) => {
    if (!showCard) return;

    event.preventDefault();
    showCard = false;
    cardOpen = true;
  };
</script>

<Dropdown.Root>
  <Dropdown.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        bind:this={trigger}
        type="button"
        class={cn(
          "inline-flex min-h-7 min-w-0 max-w-full items-center gap-1.5 rounded-sm text-left text-[13px] leading-5 text-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground",
          className,
        )}
        aria-label={menuLabel}
        data-external-wait-chip={wait.id}
      >
        <Hourglass class={cn("size-3.5 shrink-0", PHASE_TONES.waiting)} aria-hidden="true" />
        <span class="min-w-0 [overflow-wrap:anywhere]"
          >{m.people_wait_label({ name: wait.name })}</span
        >
        <span class="shrink-0 text-muted-foreground">{m.people_external_mark()}</span>
        {#if wait.probable}
          <span class="shrink-0 text-muted-foreground" data-external-wait-probable="">
            {m.people_probably_mark()}
          </span>
        {/if}
        <ChevronDown class="size-3 shrink-0 opacity-60" aria-hidden="true" />
      </button>
    {/snippet}
  </Dropdown.Trigger>

  <Dropdown.Content align="start" class="w-64" onCloseAutoFocus={handOff}>
    <Dropdown.Group>
      <Dropdown.GroupHeading class="whitespace-normal text-pretty">
        <MachineText wrap class="line-clamp-3 text-xs font-normal leading-4">
          {wait.why}
        </MachineText>
      </Dropdown.GroupHeading>
      <Dropdown.Item
        onSelect={() => void resolve.mutate({ id: wait.id, resolution: "manual" })}
        data-external-wait-answered=""
      >
        <Check class="mr-2" />
        {m.people_card_they_answered()}
      </Dropdown.Item>
      <Dropdown.Item onSelect={() => void resolve.mutate({ id: wait.id, resolution: "dismissed" })}>
        <X class="mr-2" />
        {m.people_card_dismiss()}
      </Dropdown.Item>
    </Dropdown.Group>
    <Dropdown.Separator />
    <Dropdown.Item onSelect={() => (showCard = true)} data-external-wait-about="">
      <UserRound class="mr-2" />
      {m.people_card_about({ name: wait.name })}
    </Dropdown.Item>
  </Dropdown.Content>
</Dropdown.Root>

<PersonCardSurface
  personId={wait.personId}
  name={wait.name}
  anchor={trigger}
  bind:open={cardOpen}
  {context}
/>
