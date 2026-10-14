<script lang="ts">
  import type { CircleKind, DraftCircle, ExistingCircle } from "./types";
  import Check from "@lucide/svelte/icons/check";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Lock from "@lucide/svelte/icons/lock";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { Button, Command, Popover, ToggleGroup } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import { testIdProps } from "$lib/utils";
  import { circleDisplayName } from "./circleDraftGroup";
  import { destinationNotes, pickableCircles } from "./destinationNotes";
  import { kindHint, kindLabel, kindReason, shownKind } from "./kindReason";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    circle: DraftCircle;
  }

  const KINDS: readonly CircleKind[] = ["chat", "posts"];

  const ROW_LABEL_CLASS = "text-xs leading-8 text-muted-foreground";

  const NOTE_CLASS = "max-w-prose text-pretty text-xs leading-[1.35] text-muted-foreground";

  const { circle }: Props = $props();

  const workbench = useWorkbench();
  const { actions } = workbench;

  let picking = $state(false);
  let query = $state("");

  const label = $derived(circleDisplayName(circle));
  const kind = $derived(shownKind(circle));
  const destination = $derived(
    Option.map(
      Option.fromNullable(circle.existingTeamId),
      (teamId): ExistingCircle =>
        Option.getOrElse(
          Array.findFirst(workbench.existingCircles, (existing) => existing.id === teamId),
          () => ({
            id: teamId,
            name: circle.name,
            emoji: circle.emoji,
            visibility: circle.visibility,
            kind: shownKind(circle),
            joined: true,
          }),
        ),
    ),
  );
  const canChangeKind = $derived(workbench.editable && circle.existingTeamId === null);
  const canChangeDestination = $derived(workbench.editable && !circle.isGeneral);
  const kindNote = $derived(
    Array.join([...Option.toArray(kindReason(circle)), kindHint(circle, workbench.provider)], " "),
  );
  const notes = $derived(circle.isGeneral ? [] : destinationNotes(circle, destination));
  const pickable = $derived(pickableCircles(circle, workbench.existingCircles));
  const matching = $derived(
    Array.filter(pickable, ({ name }) =>
      name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
    ),
  );

  const chooseKind = (next: string) => {
    const chosen = Array.findFirst(KINDS, (candidate) => candidate === next);

    Option.map(chosen, (value) => actions.setKind(circle.key, value));
  };

  const choose = (next: Option.Option<ExistingCircle>) => {
    picking = false;
    query = "";
    actions.setDestination(circle.key, next);
  };
</script>

<div
  class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-1.5"
  {...testIdProps("chatImportCircleSetup")}
>
  <span class={ROW_LABEL_CLASS}>{m.chat_import_kind_label()}</span>
  <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
    {#if canChangeKind}
      <ToggleGroup.Root
        type="single"
        variant="outline"
        size="sm"
        bind:value={() => kind, chooseKind}
        aria-label={m.chat_import_kind_group_label({ circle: label })}
        class="flex w-max shrink-0 gap-1"
        {...testIdProps("chatImportCircleKind")}
      >
        {#each KINDS as option (option)}
          <ToggleGroup.Item
            value={option}
            data-kind={option}
            class="h-8 rounded-md px-2.5 text-[13px] data-[state=on]:bg-muted"
            {...testIdProps(option === "chat" ? "chatImportCircleKindChat" : "chatImportCircleKindPosts")}
          >
            {kindLabel(option)}
          </ToggleGroup.Item>
        {/each}
      </ToggleGroup.Root>
    {:else}
      <span class="shrink-0 text-[13px] leading-8" {...testIdProps("chatImportCircleKindFixed")}>
        {kindLabel(kind)}
      </span>
    {/if}
    <p class="{NOTE_CLASS} min-w-0 flex-1 basis-56" {...testIdProps("chatImportCircleKindReason")}>
      {kindNote}
    </p>
  </div>

  {#if !circle.isGeneral}
    <span class={ROW_LABEL_CLASS}>{m.chat_import_destination_label()}</span>
    <div class="flex min-w-0 flex-col gap-1.5">
      {#if canChangeDestination}
        <Popover.Root bind:open={picking}>
          <Popover.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                variant="outline"
                size="sm"
                class="h-8 w-fit max-w-full gap-1.5 px-2.5 text-[13px]"
                aria-label={m.chat_import_destination_choose_label({ circle: label })}
                {...testIdProps("chatImportCircleDestination")}
              >
                {#if Option.isSome(destination)}
                  <span class="shrink-0 text-base leading-none" aria-hidden="true">
                    {destination.value.emoji}
                  </span>
                  <span class="min-w-0 truncate">{destination.value.name}</span>
                  <span class="shrink-0 text-muted-foreground">
                    {m.chat_import_destination_existing()}
                  </span>
                {:else}
                  <Plus class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <span class="min-w-0 truncate">{m.chat_import_destination_new()}</span>
                {/if}
                <ChevronDown class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Button>
            {/snippet}
          </Popover.Trigger>
          <Popover.Content class="w-72 p-0" align="start">
            <Command.Root
              label={m.chat_import_destination_choose_label({ circle: label })}
              shouldFilter={false}
              class="bg-transparent text-primary"
            >
              <Command.Input
                bind:value={query}
                placeholder={m.chat_import_destination_search()}
                class="h-10 md:text-[13px]"
              />
              <Command.List class="max-h-72 p-1">
                <Command.Item
                  value="new"
                  onSelect={() => choose(Option.none())}
                  class="gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10"
                  {...testIdProps("chatImportCircleDestinationNew")}
                >
                  <span class="flex w-5 shrink-0 justify-center">
                    <Plus class="size-3.5 text-muted-foreground" aria-hidden="true" />
                  </span>
                  <span class="min-w-0 flex-1 truncate">{m.chat_import_destination_new()}</span>
                  {#if Option.isNone(destination)}
                    <Check class="size-3.5 shrink-0" aria-hidden="true" />
                  {/if}
                </Command.Item>
                {#if matching.length > 0}
                  <Command.Group heading={m.chat_import_destination_yours()} class="p-0">
                    {#each matching as existing (existing.id)}
                      <Command.Item
                        value={existing.id}
                        onSelect={() => choose(Option.some(existing))}
                        class="gap-2 rounded-lg px-2 py-1.5 text-[13px] aria-selected:bg-muted/50 aria-selected:text-primary max-md:min-h-10"
                        {...testIdProps("chatImportCircleDestinationOption")}
                      >
                        <span
                          class="w-5 shrink-0 text-center text-base leading-none"
                          aria-hidden="true"
                        >
                          {existing.emoji}
                        </span>
                        <span class="min-w-0 flex-1 truncate">{existing.name}</span>
                        {#if existing.visibility === "private"}
                          <Lock class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                        {/if}
                        <span class="shrink-0 text-xs text-muted-foreground">
                          {kindLabel(existing.kind)}
                        </span>
                        {#if circle.existingTeamId === existing.id}
                          <Check class="size-3.5 shrink-0" aria-hidden="true" />
                        {/if}
                      </Command.Item>
                    {/each}
                  </Command.Group>
                {/if}
              </Command.List>
              {#if matching.length === 0 && query.trim().length > 0}
                <p class="px-3 pb-4 pt-2 text-center text-[13px] text-muted-foreground">
                  {m.chat_import_destination_empty()}
                </p>
              {/if}
            </Command.Root>
          </Popover.Content>
        </Popover.Root>
      {:else}
        <span class="text-[13px] leading-8" {...testIdProps("chatImportCircleDestinationFixed")}>
          {Option.match(destination, {
            onNone: () => m.chat_import_destination_new(),
            onSome: ({ name }) => name,
          })}
        </span>
      {/if}
      {#each notes as note (note)}
        <p class={NOTE_CLASS} {...testIdProps("chatImportCircleDestinationNote")}>{note}</p>
      {/each}
    </div>
  {/if}
</div>
