<script lang="ts">
  import type { DraftCircle } from "./types";
  import Globe from "@lucide/svelte/icons/globe";
  import Lock from "@lucide/svelte/icons/lock";
  import Pencil from "@lucide/svelte/icons/pencil";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Array, Option } from "effect";
  import CircleChatSetup from "./CircleChatSetup.svelte";
  import CircleEmojiButton from "./CircleEmojiButton.svelte";
  import { draftChannelLabel } from "./channelKind";
  import { CIRCLE_NAME_MAX_LENGTH, circleDisplayName } from "./circleDraftGroup";
  import { isExistingCircle, sourceNames } from "./circlePrivacy";
  import { circleMenuActions } from "./pickerModel";
  import { useWorkbench } from "./workbench.svelte";

  interface Props {
    circle: DraftCircle;
  }

  const { circle }: Props = $props();

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  const label = $derived(circleDisplayName(circle));
  const canEdit = $derived(workbench.editable && !circle.isGeneral);
  const existing = $derived(isExistingCircle(circle));
  const canRename = $derived(canEdit && !existing);
  const offered = $derived(circleMenuActions(circle, draft.overview.circles.length));
  const canMerge = $derived(offered.includes("merge"));
  const canToggle = $derived(offered.includes("exclude") || offered.includes("include"));
  const canChangeVisibility = $derived(
    offered.includes("makePrivate") || offered.includes("makePublic"),
  );
  const empty = $derived(circle.channels.length === 0);
  const privateCircle = $derived(circle.visibility === "private");
  const asksToWiden = $derived(privateCircle && Array.isNonEmptyReadonlyArray(circle.unwidened));
  const description = $derived(Option.getOrUndefined(draft.overview.descriptionFor(circle.key)));
  const privateNote = $derived(
    Option.filter(workbench.copy.privateChannelNote, () =>
      Array.some(circle.channels, ({ isPrivate }) => isPrivate),
    ),
  );
  const privateSources = $derived(
    Array.isNonEmptyReadonlyArray(circle.unwidened) &&
      !existing &&
      (workbench.editable || !circle.isGeneral)
      ? Option.some(
          workbench.copy.privateSources({
            channels: sourceNames({
              names: Array.map(circle.unwidened, draftChannelLabel),
              more: (count) => m.chat_import_private_sources_more({ count }),
            }),
            count: circle.unwidened.length,
          }),
        )
      : Option.none(),
  );
  const privateFollow = $derived(
    circle.isGeneral
      ? m.chat_import_private_reason_general({ circle: label })
      : m.chat_import_private_reason_circle(),
  );

  const toggleVisibility = () =>
    privateCircle ? actions.makePublic(circle.key) : actions.setVisibility(circle.key, "private");
</script>

<header class="flex flex-col gap-2 border-b border-border/70 px-4 py-3.5 sm:px-5">
  <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
    <div class="flex min-w-48 flex-1 items-center gap-2">
      {#if canRename}
        <CircleEmojiButton
          emoji={circle.emoji}
          label={m.chat_import_circle_emoji_label({ circle: label })}
          onPick={(emoji) => draft.setEmoji(circle.key, emoji)}
        />
      {:else}
        <span
          class="-ml-1.5 flex size-9 shrink-0 items-center justify-center text-2xl leading-none"
          aria-hidden="true"
        >
          {circle.emoji}
        </span>
      {/if}

      <h2
        class="flex min-w-0 flex-1 items-center gap-1.5 rounded-md text-base font-semibold tracking-[-0.01em] outline-none"
        tabindex="-1"
        {@attach ui.focus.heading}
      >
        {#if canRename}
          <label
            class="-mx-1 inline-flex h-8 min-w-0 max-w-full cursor-text items-center gap-1.5 rounded-md px-1 transition-colors hover:bg-muted/50 focus-within:bg-muted/50"
          >
            <span class="grid min-w-0 grid-cols-[minmax(0,auto)]">
              <span
                class="invisible col-start-1 row-start-1 overflow-hidden whitespace-pre pr-px"
                aria-hidden="true"
                >{circle.name || m.chat_import_circle_name_placeholder()}</span
              >
              <input
                class="col-start-1 row-start-1 w-full min-w-0 truncate bg-transparent pr-px outline-none placeholder:font-normal placeholder:text-muted-foreground"
                value={circle.name}
                size={1}
                maxlength={CIRCLE_NAME_MAX_LENGTH}
                placeholder={m.chat_import_circle_name_placeholder()}
                aria-label={m.chat_import_circle_name_label()}
                aria-invalid={circle.included && circle.name.trim().length === 0}
                oninput={(event) => draft.rename(circle.key, event.currentTarget.value)}
                {@attach ui.focus.name}
              >
            </span>
            <Pencil class="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </label>
        {:else}
          <span class="truncate">{label}</span>
          {#if circle.isGeneral && workbench.editable}
            <Globe class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span class="sr-only">{m.chat_import_general_always_included()}</span>
          {/if}
        {/if}
        {#if privateCircle}
          <Lock class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        {/if}
      </h2>
    </div>

    {#if canEdit && (canMerge || canToggle || canChangeVisibility)}
      <div class="flex shrink-0 items-center gap-1.5">
        {#if canMerge}
          <Button
            variant="outline"
            size="sm"
            class="h-8 px-2.5 text-[13px]"
            aria-haspopup="dialog"
            onclick={(event) =>
              ui.picker.show(event.currentTarget, { kind: "merge", key: circle.key })}
          >
            {m.chat_import_merge_into()}
          </Button>
        {/if}
        {#if canToggle}
          <Button
            variant="outline"
            size="sm"
            class="h-8 px-2.5 text-[13px]"
            onclick={() => actions.setIncluded(circle.key, !circle.included)}
          >
            {circle.included ? m.chat_import_dont_create() : m.chat_import_create_it()}
          </Button>
        {/if}
        {#if canChangeVisibility}
          <Button
            variant="outline"
            size="sm"
            class="h-8 px-2.5 text-[13px]"
            aria-haspopup={asksToWiden ? "dialog" : undefined}
            onclick={toggleVisibility}
          >
            {privateCircle ? m.chat_import_make_public() : m.chat_import_make_private()}
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  {#if !empty || privateCircle}
    <p class="text-[13px] leading-5 text-muted-foreground tabular-nums">
      {#if empty}
        {m.chat_import_circle_empty_title()}
      {:else}
        {m.chat_import_count_channels({ count: circle.channels.length })}
        <span aria-hidden="true">·</span>
        {privateCircle
          ? m.chat_import_count_people_up_to({ count: circle.people })
          : m.chat_import_count_people({ count: circle.people })}
      {/if}
      {#if privateCircle}
        <span aria-hidden="true">·</span>
        {m.chat_import_circle_private()}
      {/if}
    </p>
  {/if}

  {#if description}
    <p class="line-clamp-2 max-w-prose text-pretty text-[13px] leading-5">{description}</p>
  {/if}

  {#if workbench.chat && (circle.included || circle.isGeneral)}
    <CircleChatSetup {circle} />
  {/if}

  {#if circle.isGeneral}
    <p class="max-w-prose text-pretty text-xs leading-[1.35] text-muted-foreground">
      {m.chat_import_general_note()}
    </p>
  {:else if !circle.included}
    <p class="max-w-prose text-pretty text-xs leading-[1.35] text-muted-foreground">
      {workbench.copy.circleExcluded}
    </p>
  {/if}

  {#if Option.isSome(privateSources)}
    <p
      class="flex max-w-prose items-start gap-1.5 text-pretty text-xs leading-[1.35] text-muted-foreground"
    >
      <Lock class="mt-px size-3 shrink-0" aria-hidden="true" />
      <span>
        {privateSources.value}
        {#if workbench.editable}
          {privateFollow}
        {/if}
      </span>
    </p>
  {/if}

  {#if Option.isSome(privateNote)}
    <p class="max-w-prose text-pretty text-xs leading-[1.35] text-muted-foreground">
      {privateNote.value}
    </p>
  {/if}
</header>
