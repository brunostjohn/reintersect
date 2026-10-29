<script lang="ts">
  import type { PublicLinkEntry } from "@reintersect/effect/publicLinks";
  import type { JSONContent } from "@tiptap/core";
  import type {
    StoryDocumentChromeSlot,
    StoryEditorSlot,
  } from "$lib/components/stories/document/types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { NotificationKeys } from "@reintersect/effect/schema";
  import { HocuspocusRoom, HocuspocusSocket } from "@reintersect/hocuspocus-svelte";
  import { STORY_REACTION_WHOLE_STORY_KEY } from "@reintersect/tiptap/isomorphic/story/attrs";
  import { mutators, queries } from "@reintersect/zero";
  import { Array, Option } from "effect";
  import { onMount, untrack } from "svelte";
  import { toast } from "svelte-sonner";
  import { goto, replaceState } from "$app/navigation";
  import { page } from "$app/state";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import PublicLinkDialog from "$lib/components/publicLinks/PublicLinkDialog.svelte";
  import { useStoryPublicLink } from "$lib/components/publicLinks/useStoryPublicLink.svelte";
  import StoryHistoryTap from "$lib/components/stories/aside/StoryHistoryTap.svelte";
  import { useStoryScreenTab } from "$lib/components/stories/aside/storyScreenTab.svelte";
  import StoryRoomEditor from "$lib/components/stories/document/StoryRoomEditor.svelte";
  import {
    StoryDocumentChrome as DocumentChrome,
    provideStoryDocumentReadiness,
    storyAudienceGate,
    storyLiveAdapter,
  } from "$lib/components/stories/document/storyDocumentChrome";
  import { provideStoryEditorAdapter } from "$lib/components/stories/document/storyEditorAdapter";
  import { useStoryProjection } from "$lib/components/stories/document/useStoryProjection.svelte";
  import StoryMergeDialog from "$lib/components/stories/merge/StoryMergeDialog.svelte";
  import { isStoryMergeRefusal } from "$lib/components/stories/merge/storyMerge";
  import { storyPresence } from "$lib/components/stories/presence/storyPresence";
  import { storyPath } from "$lib/components/stories/storiesPage";
  import { storyOpenedFrom, withoutStoryOpenedFrom } from "$lib/components/stories/storyOpenedFrom";
  import { storyDisplayTitle } from "$lib/components/stories/storyTitle";
  import { StoryComposePage } from "$lib/components/stories/thread/storyComposePage.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { useNotificationRead, useTitle } from "$lib/hooks";
  import { useAppStartupReady } from "$lib/stores/appStartup.svelte";
  import {
    STORY_COLLAB_URL,
    StoryCollabSession,
  } from "$lib/stories/collab/storyCollabSession.svelte";
  import { StoryCollabState, storyCollabBlanked } from "$lib/stories/collab/storyCollabState";
  import { storyJsonContent } from "$lib/stories/collab/storySnapshot";
  import { wrapApollo } from "$lib/utils";
  import StoryScreenView from "./StoryScreenView.svelte";
  import {
    hasViewerStoryReaction,
    storyReactionsOldestFirst,
    viewerStoryReactions,
  } from "./storyReactions";
  import { useStoryReadMark } from "./storyReadMark.svelte";
  import { storyCollabNotice, storyFallbackDoc } from "./storyScreenState";

  interface Props {
    storyId: string;
  }

  const { storyId }: Props = $props();

  const screenStoryId = untrack(() => storyId);

  const auth = useAuthContext();
  const readiness = provideStoryDocumentReadiness({ armed: false });
  const screenTab = useStoryScreenTab(screenStoryId);

  const story = useZeroQuery(() => queries.stories.byId({ storyId }));
  const phaseChanges = useZeroQuery(() => queries.stories.phaseChanges({ storyId }));
  const reactions = useZeroQuery(() => queries.stories.reactions({ storyId }));
  const viewer = useZeroQuery(() => queries.people.person({ memberId: auth.memberId }));
  const projection = useStoryProjection({
    target: () => ({ memberId: auth.memberId, storyId }),
    known: () => row !== undefined,
  });
  const session = new StoryCollabSession({
    storyId: screenStoryId,
    snapshotRoom: () => {
      if (compose.state !== undefined) return undefined;
      if (projection.status === "ready") return projection.snapshot?.room ?? null;
      if (projection.status === "error") return null;

      return undefined;
    },
    projection,
  });
  const react = useZeroMutation(() => ({
    mutator: mutators.stories.react,
    errorMessage: m.stories_page_react_failed(),
  }));
  const unreact = useZeroMutation(() => ({
    mutator: mutators.stories.unreact,
    errorMessage: m.stories_page_unreact_failed(),
  }));
  const merge = useZeroMutation(() => ({
    mutator: mutators.stories.merge,
    settlement: "authoritative",
    onSuccess: () => {
      mergeOpen = false;
    },
    onError: ({ error }, { intoStoryId }) => {
      if (isStoryMergeRefusal(error)) mergeRefused = [...mergeRefused, intoStoryId];
      else toast.error(m.stories_page_merge_failed());
    },
  }));

  const compose = new StoryComposePage({
    storyId: screenStoryId,
    story: () => row,
    projection,
  });

  const { runs } = provideStoryEditorAdapter({
    storyId: screenStoryId,
    story: () => story.current ?? undefined,
    live: storyLiveAdapter,
  });

  let orphanedAnchorKeys = $state.raw<ReadonlySet<string>>(new Set());
  let liveHistory = $state.raw<ReadonlyArray<JSONContent> | null>(null);
  let mergeOpen = $state(false);
  let mergeRefused = $state.raw<ReadonlyArray<string>>([]);
  let shareOpen = $state(false);
  let shareEntry = $state<PublicLinkEntry>("story_header");

  const row = $derived(story.current ?? undefined);
  const mergedInto = $derived(row?.mergedIntoStoryId ?? null);
  const unavailable = $derived(
    mergedInto === null &&
      (story.notFound ||
        projection.status === "unavailable" ||
        StoryCollabState.$is("Unavailable")(session.state)),
  );
  const content = $derived.by(() => {
    if (mergedInto !== null || storyCollabBlanked(session.state)) return undefined;
    if (session.paint !== null) return session.paint;
    if (projection.snapshot !== undefined) return storyJsonContent(projection.snapshot.doc);
    if (projection.status === "error" && row !== undefined) return storyFallbackDoc(row);

    return undefined;
  });
  const memoKey = $derived(
    session.paint === null
      ? `story:${storyId}:snapshot:${projection.updatedAt}`
      : `story:${storyId}:paint:${session.paintVersion}`,
  );
  const collaborator = $derived(
    viewer.current === undefined
      ? undefined
      : {
          memberId: auth.memberId,
          name: userDisplayName(viewer.current.user),
          avatarUrl: wrapApollo(viewer.current.user?.image) ?? null,
        },
  );
  const notice = $derived(storyCollabNotice(session.state));
  const reactionRows = $derived(
    reactions.complete || reactions.incompleteWithData
      ? storyReactionsOldestFirst(reactions.current ?? [])
      : undefined,
  );

  const publicLink = useStoryPublicLink(() => row);

  useTitle((titleStore) => {
    const title = row?.title.trim() ?? "";

    titleStore.title = m.stories_story_page_title({
      emoji: row?.emoji ?? "",
      title: title.length > 0 ? title : m.stories_untitled(),
    });
  });
  useAppStartupReady(
    () =>
      unavailable || ((content !== undefined || compose.state !== undefined) && readiness.revealed),
    "story",
  );
  useNotificationRead(() =>
    row === undefined || mergedInto !== null ? undefined : NotificationKeys.story(storyId),
  );
  useStoryReadMark({
    storyId: screenStoryId,
    known: () => row !== undefined && mergedInto === null,
  });

  $effect(() => {
    if (mergedInto !== null) void goto(storyPath(mergedInto), { replaceState: true });
  });

  onMount(() => {
    screenTab.arrived();

    if (Option.isNone(storyOpenedFrom(page.url.searchParams))) return;

    analytics.capture("story_opened", { story_id: screenStoryId, from: "reference" });
    replaceState(withoutStoryOpenedFrom(page.url), page.state);
  });

  const viewerReactions = (emoji: string) => ({
    reactions: reactionRows ?? [],
    orphanedAnchorKeys,
    viewerId: auth.memberId,
    emoji,
  });

  const onunreact = (emoji: string) =>
    Array.forEach(
      viewerStoryReactions(viewerReactions(emoji)),
      ({ anchorKey }) => void unreact.mutate({ storyId, emoji, anchorKey }),
    );

  const onreact = (emoji: string) => {
    if (hasViewerStoryReaction(viewerReactions(emoji))) {
      void unreact.mutate({ storyId, emoji, anchorKey: STORY_REACTION_WHOLE_STORY_KEY });
      return;
    }

    void react.mutate({ id: createId(), storyId, emoji, createdAt: Date.now(), gate: null });
  };

  const openShare = (entry: PublicLinkEntry) => {
    shareEntry = entry;
    shareOpen = true;
  };
</script>

{#snippet chrome({ controller, live, staticLayer }: StoryDocumentChromeSlot)}
  {#if content !== undefined}
    <DocumentChrome
      {controller}
      {live}
      {staticLayer}
      {content}
      storyId={screenStoryId}
      audienceGate={row === undefined ? null : storyAudienceGate(row)}
      runs={runs.current ?? []}
      quiet={notice !== "none"}
      onorphanedchange={(keys) => (orphanedAnchorKeys = keys)}
    />
  {/if}

  <StoryHistoryTap
    editor={live && controller?.isAttached ? controller.editor : null}
    onchange={(blocks) => (liveHistory = blocks)}
  />
{/snippet}

{#snippet editor({ onready }: StoryEditorSlot)}
  {#if collaborator !== undefined && session.mountKey !== null}
    <HocuspocusSocket url={STORY_COLLAB_URL}>
      {#key session.mountKey}
        <HocuspocusRoom name={session.room ?? ""} token={session.token}>
          <StoryRoomEditor {session} user={collaborator} {onready} />
        </HocuspocusRoom>
      {/key}
    </HocuspocusSocket>
  {/if}
{/snippet}

<StoryScreenView
  {storyId}
  story={mergedInto === null ? row : undefined}
  {content}
  {memoKey}
  {unavailable}
  loadFailed={projection.status === "error" && session.paint === null && !session.live}
  live={session.live}
  {notice}
  presence={storyPresence({ states: session.awareness, viewerId: auth.memberId })}
  phaseChanges={phaseChanges.current ?? []}
  reactions={reactionRows}
  historyBlocks={liveHistory ?? undefined}
  bind:tab={() => screenTab.current, screenTab.choose}
  {orphanedAnchorKeys}
  {editor}
  {chrome}
  {onreact}
  {onunreact}
  onmerge={() => (mergeOpen = true)}
  share={{ known: publicLink.known, shareable: publicLink.shareable, open: openShare }}
  compose={compose.state}
  onretry={projection.retry}
  onretrycollab={session.retry}
/>

{#if row !== undefined}
  <StoryMergeDialog
    bind:open={mergeOpen}
    storyId={screenStoryId}
    title={storyDisplayTitle(row.title)}
    refused={mergeRefused}
    pending={merge.isPending}
    onmerge={({ id }) => void merge.mutate({ storyId: screenStoryId, intoStoryId: id })}
  />
{/if}

{#if publicLink.source !== undefined && publicLink.visible}
  <PublicLinkDialog bind:open={shareOpen} source={publicLink.source} entry={shareEntry} />
{/if}
