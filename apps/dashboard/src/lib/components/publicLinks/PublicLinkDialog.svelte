<script lang="ts">
  import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
  import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
  import Code from "@lucide/svelte/icons/code";
  import MessageSquareReply from "@lucide/svelte/icons/message-square-reply";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Users from "@lucide/svelte/icons/users";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, IsPhone, Switch, useTimestamp } from "@reintersect/ui";
  import { Match } from "effect";
  import { tick, untrack } from "svelte";
  import { analytics } from "$lib/analytics";
  import CallSpinner from "$lib/components/calls/stage/CallSpinner.svelte";
  import { useAgentNoun } from "$lib/preferences";
  import LabeledCopyButton from "./LabeledCopyButton.svelte";
  import PublicLinkShapeChoice from "./PublicLinkShapeChoice.svelte";
  import {
    dialogKindCopy,
    freshnessCopy,
    shapeConfirmCopy,
    storyRefusalCopy,
    updateConfirmCopy,
  } from "./publicLinkDialogCopy";
  import ShareLinkDialog from "./ShareLinkDialog.svelte";
  import { usePublicLink } from "./usePublicLink.svelte";

  interface Props {
    open?: boolean;
    source: PublicLinkSource;
    entry: PublicLinkEntry;
  }

  interface Inclusion {
    icon: typeof MessageSquareReply;
    label: string;
    hint: string;
    initial: boolean;
    shared: boolean | undefined;
    confirmOn: string;
    confirmOff: string;
  }

  let { open = $bindable(false), source, entry }: Props = $props();

  const uid = $props.id();
  const store = usePublicLink(() => source);
  const agentNoun = useAgentNoun();
  const isPhone = new IsPhone();
  const snapshotTime = useTimestamp(() => ({
    time: new Date(store.link?.snapshotAt ?? 0),
    format: "date",
    includeTime: true,
    live: false,
  }));

  let draftInclude = $state<boolean | null>(null);
  let confirmInclude = $state<boolean | null>(null);
  let draftShape = $state<PublicLinkShape>("outcome");
  let confirmShape = $state<PublicLinkShape | null>(null);
  let includeSwitch = $state<HTMLElement | null>(null);
  let shapeChoice = $state<ReturnType<typeof PublicLinkShapeChoice>>();
  let updateButton = $state<HTMLElement | null>(null);
  let cancelButton = $state<HTMLElement | null>(null);

  const disabled = $derived(store.ready && !store.workspaceEnabled);
  const url = $derived(store.loadFailed || disabled ? null : store.url);
  const shared = $derived(url === null ? undefined : store.link);
  const managed = $derived(shared !== undefined && store.shareable);
  const actionHeight = $derived(isPhone.current ? "h-9" : "h-8");

  const kindCopy = $derived(dialogKindCopy(source, shared));
  const inclusion = $derived(
    Match.value(source).pipe(
      Match.withReturnType<Inclusion | null>(),
      Match.discriminatorsExhaustive("kind")({
        post: () => ({
          icon: MessageSquareReply,
          label: m.public_links_dialog_replies_label(),
          hint: m.public_links_dialog_replies_hint(),
          initial: true,
          shared: shared?.includeReplies,
          confirmOn: m.public_links_confirm_replies_on(),
          confirmOff: m.public_links_confirm_replies_off(),
        }),
        passport: () => ({
          icon: Users,
          label: m.public_links_dialog_people_label(),
          hint: m.public_links_dialog_people_hint(),
          initial: false,
          shared: shared?.includePeople,
          confirmOn: m.public_links_confirm_people_on(),
          confirmOff: m.public_links_confirm_people_off(),
        }),
        decision: () => null,
        agentChat: () => null,
        chatMessage: () => null,
        chatConversation: () => null,
        story: () => null,
      }),
    ),
  );
  const shaped = $derived(source.kind === "chatConversation");
  const messageCount = $derived(source.kind === "chatConversation" ? source.messageCount : 0);
  const sharedShape = $derived(shared?.shape ?? "outcome");
  const wholeLocked = $derived(shaped && sharedShape === "whole" && !store.canWiden);
  const showsShape = $derived(
    shaped &&
      store.ready &&
      store.shareable &&
      !store.loadFailed &&
      (shared === undefined || store.canWiden || sharedShape === "whole"),
  );
  const shapeChosen = $derived(confirmShape ?? shared?.shape ?? draftShape);
  const sharedInclude = $derived(inclusion?.shared ?? false);
  const draftIncluded = $derived(draftInclude ?? inclusion?.initial ?? false);
  const includeChecked = $derived(confirmInclude ?? inclusion?.shared ?? draftIncluded);
  const offHint = $derived.by(() => {
    if (disabled) return m.public_links_dialog_disabled_hint();
    if (store.refusal !== null) return storyRefusalCopy(store.refusal, agentNoun.lower);

    return m.public_links_dialog_off_hint();
  });
  const copy = $derived({
    ...kindCopy,
    offHint,
    description: m.public_links_dialog_description(),
    offTitle: disabled ? m.public_links_dialog_disabled_title() : m.public_links_dialog_off_title(),
    onTitle: m.public_links_dialog_on_title(),
    linkLabel: m.public_links_dialog_link_label(),
    create: m.public_links_dialog_create(),
    creating: m.public_links_dialog_creating(),
    stop: m.public_links_dialog_stop(),
    updating: m.public_links_dialog_updating(),
  });
  const failure = $derived(
    store.loadFailed
      ? {
          title: m.public_links_dialog_load_failed(),
          hint: m.common_feedback_check_connection_then_try_again(),
          onRetry: store.retry,
        }
      : undefined,
  );

  const freshnessLine = $derived(
    freshnessCopy({
      freshness: store.freshness,
      kind: source.kind,
      time: snapshotTime.time ?? "",
    }),
  );
  const confirmMessage = $derived.by(() => {
    if (shared !== undefined && confirmShape !== null) {
      return shapeConfirmCopy({ shape: confirmShape, messageCount });
    }
    if (shared === undefined || confirmInclude === null) return null;
    if (inclusion === null || confirmInclude === sharedInclude) {
      return updateConfirmCopy({ source, sharedShape, freshness: store.freshness });
    }

    return confirmInclude ? inclusion.confirmOn : inclusion.confirmOff;
  });

  const settled = $derived(open && (store.ready || store.loadFailed));

  $effect(() => {
    if (!settled) return;

    untrack(() =>
      analytics.capture("public_link_dialog_opened", {
        link_kind: source.kind,
        entry,
        has_link: store.link !== undefined,
      }),
    );
  });

  const clearConfirm = () => {
    confirmInclude = null;
    confirmShape = null;
  };

  const setOpen = (next: boolean) => {
    open = next;
    if (!next) clearConfirm();
  };

  const chooseShape = (next: PublicLinkShape) => {
    confirmInclude = null;

    if (shared === undefined) draftShape = next;
    else confirmShape = next === sharedShape ? null : next;
  };

  const flipInclude = (next: boolean) => {
    if (shared === undefined) draftInclude = next;
    else confirmInclude = next === sharedInclude ? null : next;
  };

  const askToUpdate = async () => {
    if (shared === undefined) return;

    confirmShape = null;
    confirmInclude = sharedInclude;
    await tick();
    cancelButton?.focus();
  };

  const cancelUpdate = async () => {
    const fromShape = confirmShape !== null;
    const origin = confirmInclude === sharedInclude ? "footer" : "switch";

    clearConfirm();
    await tick();

    if (fromShape) shapeChoice?.focusChosen();
    else (origin === "footer" ? updateButton : includeSwitch)?.focus();
  };

  const confirmUpdate = () => {
    if (confirmShape !== null) store.update(false, confirmShape);
    else if (confirmInclude !== null) store.update(confirmInclude);

    clearConfirm();
  };

  const create = () => {
    if (shaped) store.create(false, draftShape);
    else store.create(draftIncluded);
  };

  const stop = () => {
    clearConfirm();
    store.stop();
  };

  const copyLink = async (text: string) => {
    await copyTextToClipboard(text);

    if (shared !== undefined) {
      analytics.capture("public_link_copied", {
        link_kind: source.kind,
        target_link_id: shared.id,
        link_surface: "dialog",
      });
    }
  };

  const copyEmbed = async (code: string) => {
    await copyTextToClipboard(code);

    if (shared !== undefined) {
      analytics.capture("public_link_embed_copied", {
        link_kind: source.kind,
        target_link_id: shared.id,
      });
    }
  };
</script>

{#snippet updateGlyph()}
  <span class="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
    {#if store.pending === "update"}
      <CallSpinner />
    {:else}
      <RefreshCw />
    {/if}
  </span>
{/snippet}

<ShareLinkDialog
  bind:open={() => open, setOpen}
  link={url}
  pending={store.pending}
  {copy}
  canCreate={store.shareable}
  canStop={store.shareable}
  loading={!(store.ready || store.loadFailed)}
  {failure}
  onCreate={create}
  onStop={stop}
  onCopy={copyLink}
>
  {#if inclusion && store.ready && store.shareable && !store.loadFailed}
    <div class="flex items-center gap-4">
      <label for={`${uid}-include`} class="flex min-w-0 flex-1 cursor-pointer select-none gap-3">
        <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
          <inclusion.icon class="size-4 text-muted-foreground" />
        </span>
        <span class="flex min-w-0 flex-col gap-0.5">
          <span class="text-sm font-medium leading-5">{inclusion.label}</span>
          <span class="text-pretty text-[13px] leading-snug text-muted-foreground">
            {inclusion.hint}
          </span>
        </span>
      </label>
      <Switch
        id={`${uid}-include`}
        bind:ref={includeSwitch}
        bind:checked={() => includeChecked, flipInclude}
        disabled={store.pending !== null}
      />
    </div>
  {/if}

  {#if showsShape}
    <PublicLinkShapeChoice
      bind:this={shapeChoice}
      value={shapeChosen}
      {messageCount}
      disabled={store.pending !== null}
      onchange={chooseShape}
    />
  {/if}

  {#if managed && store.embedCode}
    {@const embedCode = store.embedCode}
    <div class="flex items-center gap-4">
      <div class="flex min-w-0 flex-1 gap-3">
        <span class="flex h-5 shrink-0 items-center" aria-hidden="true">
          <Code class="size-4 text-muted-foreground" />
        </span>
        <div class="flex min-w-0 flex-col gap-0.5">
          <p class="text-sm font-medium leading-5">{m.public_links_dialog_embed_label()}</p>
          <p class="text-pretty text-[13px] leading-snug text-muted-foreground">
            {m.public_links_dialog_embed_hint()}
          </p>
        </div>
      </div>
      <LabeledCopyButton
        label={m.public_links_dialog_embed_copy()}
        errorToast={m.common_feedback_copy_failed_try_again()}
        class={cn("px-3", actionHeight)}
        disabled={store.pending !== null}
        copy={() => copyEmbed(embedCode)}
      />
    </div>
  {/if}

  {#if managed}
    <div class="@container border-t border-border/70 pt-4">
      {#if confirmMessage}
        <div class="flex flex-col gap-3 @sm:flex-row @sm:items-center">
          <p
            id={`${uid}-confirm`}
            class="min-w-0 flex-1 text-pretty text-[13px] leading-snug text-muted-foreground"
          >
            {confirmMessage}
          </p>
          <div class="flex shrink-0 items-center justify-end gap-2">
            <Button
              bind:ref={cancelButton}
              variant="ghost"
              class={cn("px-3", actionHeight)}
              aria-describedby={`${uid}-confirm`}
              onclick={() => void cancelUpdate()}
            >
              {m.common_actions_cancel()}
            </Button>
            <Button
              variant="outline"
              class={cn("gap-2 px-3", actionHeight)}
              aria-describedby={`${uid}-confirm`}
              onclick={confirmUpdate}
            >
              {@render updateGlyph()}
              {m.public_links_dialog_update()}
            </Button>
          </div>
        </div>
      {:else}
        <div class="flex items-center gap-3">
          <p class="min-w-0 flex-1 text-pretty text-[13px] leading-snug text-muted-foreground">
            {#if store.sharerName}
              {m.public_links_dialog_shared_by({ name: store.sharerName })}
              <span aria-hidden="true">·</span>
            {/if}
            {freshnessLine}
          </p>
          {#if !wholeLocked}
            <Button
              bind:ref={updateButton}
              variant="outline"
              class={cn("shrink-0 gap-2 px-3", actionHeight)}
              disabled={store.pending !== null}
              aria-busy={store.pending === "update" || undefined}
              onclick={() => void askToUpdate()}
            >
              {@render updateGlyph()}
              {m.public_links_dialog_update()}
            </Button>
          {/if}
        </div>
      {/if}
    </div>
  {/if}
</ShareLinkDialog>
