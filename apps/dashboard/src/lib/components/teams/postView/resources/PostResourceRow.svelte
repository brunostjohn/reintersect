<script module lang="ts">
  import { m } from "@reintersect/copy/messages";

  const STATE_LABELS: Record.ReadonlyRecord<string, string> = {
    open: m.common_labels_state_open(),
    merged: m.common_labels_state_merged(),
    closed: m.common_labels_state_closed(),
  };
  const QUIET_STATES = ["merged", "closed"];
  const KINDS = {
    "github:pr:": { icon: GitPullRequest, label: m.circles_resource_kind_pull_request() },
    "github:issue:": { icon: CircleDot, label: m.circles_resource_kind_issue() },
  };

  const referenceKind = (externalRef: string) =>
    Record.keys(KINDS).find((prefix) => externalRef.startsWith(prefix)) ?? null;
  const ROW_CLASS =
    "relative flex items-center gap-2 rounded-lg border border-border px-2.5 py-2 transition-colors [@media(hover:hover){&:hover:not(:has([data-resource-menu]:hover))}]:bg-muted/40";
  const LEAD_CLASS = "flex min-w-0 flex-1 items-center gap-2 rounded-lg";
  const UNSYNCED_LABEL = m.circles_resource_unsynced();
</script>

<script lang="ts">
  import type { AddressedExternalReferenceTarget } from "@reintersect/effect/schema";
  import type { Snippet } from "svelte";
  import type { ResourceRow } from "./types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import CircleDot from "@lucide/svelte/icons/circle-dot";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import GitPullRequest from "@lucide/svelte/icons/git-pull-request";
  import Link from "@lucide/svelte/icons/link";
  import Reply from "@lucide/svelte/icons/reply";
  import Unlink from "@lucide/svelte/icons/unlink";
  import { singleLineText, targetOfConnectorResource } from "@reintersect/effect/schema";
  import {
    LinkPreviewHost,
    ReferenceGlyph,
    useReintersectReference,
  } from "@reintersect/tiptap-svelte";
  import {
    Button,
    cn,
    copyTextToClipboard,
    DropdownContextMenu,
    useIsPhone,
  } from "@reintersect/ui";
  import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
  import { Option, Record } from "effect";
  import { hasContext, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { getUrl, openUrlInNewContext, testIdProps } from "$lib/utils";
  import LinearStateIcon from "./LinearStateIcon.svelte";
  import ResourceChip from "./ResourceChip.svelte";
  import {
    externalReference,
    githubFilePath,
    openResourceLabel,
    referenceAttrsOfTarget,
    referenceGlyphAttrs,
  } from "./reference";

  interface Props {
    row: ResourceRow;
    canManage: boolean;
    trailing?: Snippet;
    onopen: (row: ResourceRow) => void;
    onunlink: (row: ResourceRow) => void;
  }

  const { row, canManage, onopen, onunlink, trailing }: Props = $props();

  const replyComposer = useReplyComposerTarget();
  const isPhone = useIsPhone();

  let dropdownOpen = $state(false);
  let contextMenuOpen = $state(false);
  let insertedIntoReply = $state(false);
  let leadLink = $state<HTMLAnchorElement | null>(null);
  let previewHost = $state<ReturnType<typeof LinkPreviewHost>>();

  const openLabel = $derived(openResourceLabel(row.provider, row.externalRef));
  const reference = $derived(externalReference(row.externalRef));
  const kind = $derived(referenceKind(row.externalRef));
  const KindIcon = $derived(kind === null ? null : KINDS[kind].icon);
  const unsynced = $derived(!row.synced);
  const identifier = $derived(reference.primary);
  const file = $derived.by(() => {
    const path = githubFilePath(row.externalRef);

    if (path === null) return null;

    const split = path.lastIndexOf("/") + 1;

    return { directory: path.slice(0, split), name: path.slice(split), path };
  });
  const leadUnsynced = $derived(unsynced && identifier === null);
  const stateLabel = $derived.by(() => {
    if (leadUnsynced) return null;
    if (unsynced) return UNSYNCED_LABEL;

    return row.state === null ? null : (STATE_LABELS[row.state.toLowerCase()] ?? row.state);
  });
  const quiet = $derived(row.state !== null && QUIET_STATES.includes(row.state.toLowerCase()));
  const reintersectDetails = $derived(
    row.details?.provider === "reintersect" ? row.details : undefined,
  );
  const reintersect = hasContext(ZERO_CONTEXT_KEY)
    ? useReintersectReference(() => reintersectDetails)
    : undefined;
  const callWhen = $derived(reintersect?.callWhen);
  const title = $derived.by(() => {
    if (!(reintersectDetails && reintersect)) return singleLineText(row.title);
    if (reintersect.status === "private") {
      return m.circles_resource_private_reintersect({ noun: reintersect.noun });
    }

    return reintersect.callHeadline ?? reintersect.title ?? singleLineText(row.title);
  });
  const savedTitle = $derived(
    row.savedTitle !== null && singleLineText(row.savedTitle) !== title ? row.savedTitle : null,
  );
  const href = $derived(row.url);
  const sameOrigin = $derived(getUrl(href, page.url.href)?.origin === page.url.origin);
  const hasActions = $derived(href !== null || canManage);
  const referenceTarget = $derived(
    href === null
      ? Option.none<AddressedExternalReferenceTarget>()
      : Option.filter(
          targetOfConnectorResource({
            provider: row.provider,
            externalRef: row.externalRef,
            url: href,
          }),
          (target): target is AddressedExternalReferenceTarget => target.url !== undefined,
        ),
  );
  const canInsertIntoReply = $derived(
    replyComposer?.available === true && Option.isSome(referenceTarget),
  );
  const referenceTitle = $derived(row.savedTitle?.trim() ? singleLineText(row.savedTitle) : title);
  const glyphAttrs = $derived(
    Option.match(referenceTarget, {
      onNone: () => referenceGlyphAttrs(row.provider, row.externalRef),
      onSome: (target) => referenceAttrsOfTarget(target, title),
    }),
  );
  const previewProvider = $derived(
    previewHost?.controller.hover.open ? previewHost.controller.attrs?.provider : undefined,
  );
  const menuLabel = $derived(unsynced ? (identifier ?? title) : title);

  $effect(() => {
    const provider = previewProvider;
    if (provider === undefined) return;

    untrack(() =>
      analytics.capture("reference_preview_opened", { provider, opened_from: "ledger" }),
    );
  });

  const openResource = () => {
    if (href === null) return;
    if (sameOrigin) {
      leadLink?.click();
      return;
    }

    onopen(row);
    openUrlInNewContext(href);
  };

  const insertIntoReply = () => {
    const target = Option.getOrUndefined(referenceTarget);

    if (replyComposer === undefined || target === undefined) return;
    if (!replyComposer.insertExternalReference(target, { title: referenceTitle })) return;

    insertedIntoReply = true;

    analytics.capture("external_reference_inserted", {
      provider: target.provider,
      source: "resource_ledger",
      display: "chip",
    });
  };

  const copyLink = async () => {
    if (href === null) return;

    try {
      await copyTextToClipboard(href);
      toast.success(m.common_status_link_copied());
    } catch {
      toast.error(m.common_feedback_couldnt_copy_link());
    }
  };
</script>

{#snippet name()}
  {#if file !== null}
    <span class="flex min-w-0 text-[13px] leading-5" title={file.path}>
      <span class="min-w-0 truncate text-muted-foreground">{file.directory}</span>
      <span class={cn("shrink-0", quiet ? "text-muted-foreground" : "text-foreground")}>
        {file.name}
      </span>
    </span>
  {:else}
    <span
      class={cn(
        "min-w-0 truncate text-[13px] leading-5",
        quiet ? "text-muted-foreground" : "text-foreground",
      )}
      {title}
    >
      {title}
    </span>
  {/if}
{/snippet}

{#snippet lead()}
  <span
    class={cn("flex min-w-0 flex-1 flex-col", callWhen ? "gap-0.5" : "@sm:flex-row @sm:items-center @sm:gap-2")}
  >
    {#if identifier !== null || leadUnsynced}
      <span class="flex shrink-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
        <ReferenceGlyph attrs={glyphAttrs} details={row.details} />
        <span class={cn("tabular-nums", file !== null && "font-mono", leadUnsynced && "italic")}>
          {identifier ?? UNSYNCED_LABEL}
        </span>
      </span>
      {#if !unsynced}
        {@render name()}
      {/if}
    {:else}
      <span class="flex min-w-0 items-center gap-1.5">
        <ReferenceGlyph attrs={glyphAttrs} details={row.details} />
        {@render name()}
      </span>
    {/if}
    {#if callWhen && (callWhen.live || callWhen.date || callWhen.duration)}
      <span
        class="flex flex-wrap items-center gap-x-1.5 text-xs tabular-nums text-muted-foreground"
      >
        {#if callWhen.live}
          <span>{m.editor_references_call_live()}</span>
        {:else}
          {#if callWhen.date}
            <span>{callWhen.date}</span>
          {/if}
          {#if callWhen.date && callWhen.duration}
            <span aria-hidden="true">·</span>
          {/if}
          {#if callWhen.duration}
            <span>{callWhen.duration}</span>
          {/if}
        {/if}
      </span>
    {/if}
  </span>

  {#if stateLabel}
    <span
      class={cn(
        "hidden shrink-0 items-center gap-1 text-[13px] leading-5 text-muted-foreground @md:inline-flex",
        unsynced && "italic",
      )}
    >
      <LinearStateIcon stateType={row.stateType} color={row.stateColor} />
      {stateLabel}
    </span>
  {/if}

  {#if reference.repository}
    <span
      class="hidden shrink-0 items-center gap-1 text-[13px] leading-5 text-muted-foreground @md:inline-flex"
    >
      {#if KindIcon && kind}
        <KindIcon class="size-3.5 shrink-0" aria-label={KINDS[kind].label} />
      {/if}
      {reference.repository}
    </span>
  {/if}
{/snippet}

{#snippet shell()}
  <div class={ROW_CLASS} {...testIdProps("postResourceRow")}>
    {#if href === null}
      <span class={LEAD_CLASS}>{@render lead()}</span>
    {:else}
      <a
        bind:this={leadLink}
        {href}
        target={sameOrigin ? undefined : "_blank"}
        rel={sameOrigin ? undefined : "noreferrer noopener"}
        class={cn(
          LEAD_CLASS,
          "after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring",
        )}
        onclick={() => onopen(row)}
      >
        {@render lead()}
      </a>
    {/if}

    <span class="relative z-10 flex shrink-0">
      {#if trailing}
        {@render trailing()}
      {:else}
        <ResourceChip
          chipState={row.chip}
          reason={row.reason}
          {savedTitle}
          testId="postResourceChip"
        />
      {/if}
    </span>

    {#if hasActions}
      <DropdownContextMenu.Button>
        {#snippet child({ props })}
          <Button
            {...props}
            {...testIdProps("postResourceMenu")}
            data-resource-menu
            variant="ghost"
            size="icon"
            aria-label={m.circles_resource_actions_label({ name: menuLabel })}
            class="relative z-10 size-6 shrink-0 rounded-md text-muted-foreground"
          >
            <Ellipsis class="size-4" />
          </Button>
        {/snippet}
      </DropdownContextMenu.Button>
    {/if}
  </div>
{/snippet}

<!-- biome-ignore lint/a11y/noStaticElementInteractions: propagation guard, not a control -->
<div class="contents" role="presentation" oncontextmenu={(event) => event.stopPropagation()}>
  <DropdownContextMenu.Root exclusive bind:dropdownOpen bind:contextMenuOpen>
    <DropdownContextMenu.Area class="block"> {@render shell()} </DropdownContextMenu.Area>

    {#if hasActions && (dropdownOpen || contextMenuOpen)}
      <DropdownContextMenu.Content
        mobileAccessibleLabel={m.circles_resource_actions()}
        onOpenAutoFocus={() => { insertedIntoReply = false; }}
        onCloseAutoFocus={(event) => { if (insertedIntoReply) event.preventDefault(); }}
      >
        {#if href !== null}
          <DropdownContextMenu.Item closeOnSelect onSelect={openResource}>
            <ArrowUpRight class="mr-2 size-4" />
            {openLabel}
          </DropdownContextMenu.Item>
          {#if canInsertIntoReply}
            <DropdownContextMenu.Item
              closeOnSelect
              deferSelectUntilClosed
              onSelect={insertIntoReply}
            >
              <Reply class="mr-2 size-4" />
              {m.circles_insert_into_reply()}
            </DropdownContextMenu.Item>
          {/if}
          <DropdownContextMenu.Item closeOnSelect onSelect={copyLink}>
            <Link class="mr-2 size-4" />
            {m.common_actions_copy_link()}
          </DropdownContextMenu.Item>
          {#if canManage}
            <DropdownContextMenu.Separator />
          {/if}
        {/if}

        {#if canManage}
          <DropdownContextMenu.Item closeOnSelect destructive onSelect={() => onunlink(row)}>
            <Unlink class="mr-2 size-4" />
            {m.circles_resource_unlink()}
          </DropdownContextMenu.Item>
        {/if}
      </DropdownContextMenu.Content>
    {/if}
  </DropdownContextMenu.Root>
</div>

{#if href !== null}
  <LinkPreviewHost bind:this={previewHost} root={leadLink} canOpen={() => !isPhone.current} />
{/if}
