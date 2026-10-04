<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { TerminalEmptyView } from "$lib/components/agents/panel/terminal/types";
  import type { ReviewAnnotation } from "./reviewAnnotations";
  import type { ReviewDraft, ReviewFile, ReviewLineRange, ReviewTransport } from "./types.ts";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { relativeAge } from "@reintersect/ui/relativeAge";
  import { queries } from "@reintersect/zero";
  import { watch } from "runed";
  import { onDestroy, tick, untrack } from "svelte";
  import { SvelteSet } from "svelte/reactivity";
  import { toast } from "svelte-sonner";
  import { analytics } from "$lib/analytics";
  import { agentKindName } from "$lib/components/agents/composer/agentKind";
  import PanelErrorState from "$lib/components/agents/panel/PanelErrorState.svelte";
  import { usePanelTabFocus } from "$lib/components/agents/panel/panelTabFocus.svelte";
  import TerminalTabEmptyState from "$lib/components/agents/panel/terminal/TerminalTabEmptyState.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import ReviewCommentCard from "./ReviewCommentCard.svelte";
  import ReviewCommentForm from "./ReviewCommentForm.svelte";
  import ReviewDiffList from "./ReviewDiffList.svelte";
  import ReviewFileTree from "./ReviewFileTree.svelte";
  import ReviewToolbar from "./ReviewToolbar.svelte";
  import { annotationsByPath } from "./reviewAnnotations";
  import { useReviewComments } from "./reviewComments.svelte";
  import { rangeExcerpt, reviewTotals } from "./reviewFiles";
  import { lineLabel } from "./reviewPrompt";
  import { ReviewSession } from "./reviewSession.svelte";
  import { LIVE_REVIEW_TRANSPORT } from "./reviewTransport";

  interface Props {
    conversationId: string | undefined;
    conversationType: ConversationType;
    canWrite: boolean;
    active: boolean;
    focusSignal?: number;
    claimFocus?: () => boolean;
    transport?: ReviewTransport;
  }

  const {
    conversationId,
    conversationType,
    canWrite,
    active,
    focusSignal = 0,
    claimFocus = () => false,
    transport = LIVE_REVIEW_TRANSPORT,
  }: Props = $props();

  const WIDE_LAYOUT_MIN_PX = 640;
  const PATCH_PREFETCH_FILES = 12;
  const NO_ANNOTATIONS: ReadonlyArray<ReviewAnnotation> = [];
  const STORED_AGE_TICK_MS = 30_000;
  const STORED_JUST_NOW_MS = 60_000;

  const comments = useReviewComments();
  const session = new ReviewSession({
    conversationId: () => conversationId,
    active: () => active,
    transport: untrack(() => transport),
  });
  const sandbox = useZeroQuery(() =>
    conversationId === undefined ? undefined : queries.ai.codingSandbox({ conversationId }),
  );

  const collapsed = new SvelteSet<string>();

  let root = $state<HTMLElement | null>(null);
  let diffList = $state<ReturnType<typeof ReviewDiffList>>();
  let renderedPaths = $state.raw<ReadonlyArray<string>>([]);
  let width = $state(0);
  let treePreference = $state<boolean>();
  let query = $state("");
  let activePath = $state<string>();
  let drafts = $state.raw<ReadonlyArray<ReviewDraft>>([]);
  let waking = $state(false);
  let now = $state(Date.now());

  const wide = $derived(width >= WIDE_LAYOUT_MIN_PX);
  const treeOpen = $derived(treePreference ?? wide);
  const files = $derived(session.files);
  const totals = $derived(session.data === undefined ? undefined : reviewTotals(files));
  const storedAt = $derived(session.data?.storedAt);
  const storedSince = $derived.by(() => {
    if (storedAt === undefined) return undefined;

    return now - storedAt < STORED_JUST_NOW_MS
      ? m.agents_review_stored_just_now()
      : relativeAge(storedAt, now);
  });
  const browsingStored = $derived(storedAt !== undefined && sandbox.current?.state !== "Expired");
  const savedComments = $derived(comments?.items ?? []);
  const canComment = $derived(canWrite && comments !== undefined);
  const annotations = $derived(annotationsByPath(drafts, savedComments));
  const fileIndex = $derived(new Map(files.map((file, index) => [file.path, index])));
  const wantedPatches = $derived.by(() => {
    const indices = renderedPaths.flatMap((path) => fileIndex.get(path) ?? []);
    const first = indices.length === 0 ? 0 : Math.min(...indices);
    const last = indices.length === 0 ? -1 : Math.max(...indices);

    return files.slice(first, last + 1 + PATCH_PREFETCH_FILES);
  });
  const commentCounts = $derived(
    savedComments.reduce(
      (counts, comment) => counts.set(comment.path, (counts.get(comment.path) ?? 0) + 1),
      new Map<string, number>(),
    ),
  );

  const unavailableView = $derived.by((): TerminalEmptyView => {
    if (session.reason === "sandboxNotRunning" && sandbox.current?.state === "Expired") {
      return {
        title: m.agents_review_sandbox_expired_title(),
        body: m.agents_review_sandbox_expired_body({ agent: agentKindName(conversationType) }),
      };
    }

    if (session.reason === "sandboxNotRunning") {
      return {
        title: m.agents_review_sandbox_asleep_title(),
        body: m.agents_review_sandbox_asleep_body(),
        action: canWrite ? { kind: "wake", label: m.agents_review_sandbox_wake() } : undefined,
        working: waking,
      };
    }

    if (session.reason === "commitNotFound") {
      return {
        title: m.agents_review_commit_missing_title(),
        body: m.agents_review_commit_missing_body(),
      };
    }

    return {
      title: m.agents_review_no_repository_title(),
      body: m.agents_review_no_repository_body({ agent: agentKindName(conversationType) }),
    };
  });

  usePanelTabFocus({
    active: () => active,
    focusSignal: () => focusSignal,
    claimFocus: () => claimFocus(),
    focus: () => root?.focus({ preventScroll: true }),
  });

  watch(
    [() => sandbox.current?.state, () => storedAt],
    ([state, stored], previous) => {
      const woke = state === "Running" && previous?.[0] !== "Running";

      if (woke) waking = false;
      if (stored !== undefined && (state === "Running" || state === "Expired")) {
        session.refresh();
        return;
      }
      if (woke && session.status === "unavailable") session.refresh();
    },
    { lazy: true },
  );

  watch(
    () => sandbox.current?.wakeFailedAt,
    (failedAt) => {
      if (failedAt === null || failedAt === undefined || !waking) return;

      waking = false;
      toast.error(m.agents_review_sandbox_wake_failed());
    },
    { lazy: true },
  );

  $effect(() => {
    if (storedAt === undefined) return undefined;

    now = Date.now();
    const timer = setInterval(() => {
      now = Date.now();
    }, STORED_AGE_TICK_MS);

    return () => clearInterval(timer);
  });

  $effect(() => {
    const wanted = wantedPatches;

    untrack(() => session.patches.want(wanted));
  });

  const scrollToFile = async (path: string) => {
    collapsed.delete(path);
    activePath = path;
    await tick();
    diffList?.scrollToFile(path);
  };

  const selectFile = (file: ReviewFile) => {
    void scrollToFile(file.path);
    if (!wide) treePreference = false;
  };

  const openDraft = (path: string, range: ReviewLineRange) => {
    const duplicate = drafts.some(
      (draft) =>
        draft.path === path && draft.side === range.side && draft.endLine === range.endLine,
    );

    if (!duplicate) drafts = [...drafts, { ...range, key: createId(), path }];
  };

  const closeDraft = (key: string) => {
    drafts = drafts.filter((draft) => draft.key !== key);
  };

  const saveDraft = (draft: ReviewDraft, body: string) => {
    const file = files.find((candidate) => candidate.path === draft.path);
    const patch = file === undefined ? undefined : session.patches.get(file);
    const saved = comments?.add({
      path: draft.path,
      side: draft.side,
      startLine: draft.startLine,
      endLine: draft.endLine,
      excerpt: patch?.kind === "ready" ? rangeExcerpt(patch.diff, draft) : [],
      body,
    });

    if (saved === undefined || conversationId === undefined) return;

    closeDraft(draft.key);
    analytics.capture("agent_review_comment_added", {
      conversation_id: conversationId,
      agent_kind: conversationType,
      review_scope: session.selection.scope,
      line_side: draft.side,
      line_count: draft.endLine - draft.startLine + 1,
      sandbox_asleep: storedAt !== undefined,
    });
  };

  const wake = async () => {
    if (conversationId === undefined) return;

    waking = true;

    try {
      await transport.wake(conversationId);
    } catch {
      waking = false;
      toast.error(m.agents_review_sandbox_wake_failed());
    }
  };

  watch(
    () => comments?.revealRequest,
    (request) => {
      if (request === undefined || !active) return;

      comments?.consumeReveal(request.nonce);
      void scrollToFile(request.comment.path);
    },
  );

  watch(
    () => session.data,
    () => {
      const paths = new Set(files.map(({ path }) => path));

      drafts = drafts.filter((draft) => paths.has(draft.path));
    },
    { lazy: true },
  );

  onDestroy(() => session.dispose());
</script>

{#snippet annotation(item: ReviewAnnotation)}
  {#if item.kind === "draft"}
    <ReviewCommentForm
      location={m.agents_review_comment_location_unsent({ line: lineLabel(item.range) })}
      onSubmit={(body) => saveDraft(item.draft, body)}
      onCancel={() => closeDraft(item.draft.key)}
    />
  {:else}
    <ReviewCommentCard
      comment={item.comment}
      onUpdate={(body) => comments?.update(item.comment.id, body)}
      onRemove={() => comments?.remove(item.comment.id)}
    />
  {/if}
{/snippet}

<div
  bind:this={root}
  bind:clientWidth={width}
  tabindex="-1"
  class="relative flex h-full flex-col outline-none"
  data-review-tab
>
  {#if session.status !== "unavailable" || session.reason === "commitNotFound" || browsingStored}
    <ReviewToolbar
      selection={session.selection}
      data={session.data}
      {totals}
      refreshing={session.refreshing || session.status === "loading"}
      {treeOpen}
      onSelect={session.select}
      onRefresh={session.refresh}
      onToggleTree={() => (treePreference = !treeOpen)}
    />
  {/if}

  {#if session.status === "ready" && storedSince !== undefined}
    <div
      class="flex shrink-0 items-center gap-3 border-b border-border/70 bg-muted/40 px-4 py-2"
      data-review-stored
    >
      <p class="min-w-0 flex-1 text-xs text-muted-foreground">
        {m.agents_review_stored_notice({ since: storedSince })}
      </p>
      {#if canWrite}
        <Button
          variant="secondary"
          size="sm"
          class="h-7 shrink-0 text-xs"
          disabled={waking}
          onclick={() => void wake()}
        >
          {m.agents_review_sandbox_wake()}
        </Button>
      {/if}
    </div>
  {/if}

  <div class="relative min-h-0 flex-1">
    {#if session.status === "failed"}
      <PanelErrorState message={m.agents_review_load_failed()} onRetry={session.refresh} />
    {:else if session.status === "unavailable"}
      <TerminalTabEmptyState view={unavailableView} pending={waking} onAction={() => void wake()} />
    {:else if session.status !== "ready"}
      <TerminalTabEmptyState view={{ title: m.agents_review_loading(), working: true }} />
    {:else if files.length === 0}
      <TerminalTabEmptyState
        view={{ title: m.agents_review_empty_title(), body: m.agents_review_empty_body() }}
      />
    {:else}
      <div class="flex h-full min-h-0">
        <div class="flex min-w-0 flex-1 flex-col">
          {#if session.data?.truncated}
            <p
              class="shrink-0 border-b border-border/70 bg-muted/40 px-4 py-2 text-xs text-muted-foreground"
            >
              {m.agents_review_truncated()}
            </p>
          {/if}
          <div class="min-h-0 flex-1">
            <ReviewDiffList
              bind:this={diffList}
              {files}
              patchOf={session.patches.get}
              annotationsOf={(path) => annotations.get(path) ?? NO_ANNOTATIONS}
              {collapsed}
              {canComment}
              loadFile={storedAt === undefined ? session.loadFile : undefined}
              onToggle={(path) => (collapsed.has(path) ? collapsed.delete(path) : collapsed.add(path))}
              onDraft={openDraft}
              onRendered={(paths) => (renderedPaths = paths)}
              {annotation}
            />
          </div>
        </div>

        {#if treeOpen}
          <div
            class={cn(
              "flex min-h-0 flex-col bg-background",
              wide ? "w-64 shrink-0 border-l border-border/70" : "absolute inset-0 z-20",
            )}
          >
            <ReviewFileTree
              {files}
              {activePath}
              {commentCounts}
              {query}
              onQueryChange={(next) => (query = next)}
              onSelect={selectFile}
            />
          </div>
        {/if}
      </div>
    {/if}
  </div>
</div>
