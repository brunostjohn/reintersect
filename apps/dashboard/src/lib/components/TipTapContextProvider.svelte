<script lang="ts">
  import type { Snippet } from "svelte";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import {
    hasActiveVideoUploads,
    setAgentBlockAdapter,
    setCustomEmojiAdapter,
    setMentionAdapter,
    setRichContentActionRegistry,
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "@reintersect/tiptap-svelte";
  import { setFilePreviewAnalytics } from "@reintersect/ui/file-preview";
  import { setImageGalleryAnalytics } from "@reintersect/ui/image-gallery";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { Effect, Fiber, Match, Runtime } from "effect";
  import { setContext } from "svelte";
  import { beforeNavigate } from "$app/navigation";
  import { analytics } from "$lib/analytics";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import AgentReplyChatBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyChatBlock.svelte";
  import AgentReplyDecisionBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyDecisionBlock.svelte";
  import AgentReplyRunBlock from "$lib/components/teams/postView/agentReplyBlocks/AgentReplyRunBlock.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { CustomEmojiStore } from "$lib/customEmoji";
  import { APIClient, eq, ReintersectClientRuntime } from "$lib/effect";
  import { useExternalReferences } from "$lib/externalReferences/useExternalReferences";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { getDefaultMentionItems } from "$lib/mentions/defaultMentionItems";
  import { useResolveMentionLink } from "$lib/mentions/resolveMentionLink";
  import { createMentionInstant, createMentionSearch } from "$lib/mentions/searchMentions";
  import { useAgentNoun } from "$lib/preferences";
  import { useRichContentNavigationPrefetch } from "$lib/prefetches/useRichContentNavigationPrefetch.svelte";
  import { sanitizeFileName } from "$lib/sanitizeFileName";
  import { createFrecencyAdapter, FRECENCY_RECENT_LIMIT } from "$lib/search/frecency.svelte";
  import { useImageLinkPaste } from "$lib/useImageLinkPaste";
  import { toolkitLogoUrl, wrapApollo } from "$lib/utils";
  import { provideVideoAdapter } from "$lib/video/useVideoAdapter";
  import { makeVideoUploadProvider } from "$lib/video/videoUploadProvider";

  interface Props {
    children: Snippet;
  }

  interface UploadPayload {
    file: File;
    abortSignal?: AbortSignal;
  }

  const { children }: Props = $props();

  useExternalReferences();
  useImageLinkPaste();
  provideVideoAdapter();

  beforeNavigate(({ type, from, to, cancel }) => {
    if (type === "leave" || to?.url.pathname === from?.url.pathname) return;

    // biome-ignore lint/suspicious/noAlert: beforeNavigate must decide synchronously, so only a native confirm can hold the navigation
    if (hasActiveVideoUploads() && !confirm(m.video_upload_leave_confirm())) cancel();
  });

  setImageGalleryAnalytics((outcome) => {
    switch (outcome.event) {
      case "image_gallery_opened":
        analytics.capture("image_gallery_opened", outcome.properties);
        break;
      case "image_gallery_navigated":
        analytics.capture("image_gallery_navigated", outcome.properties);
        break;
      case "image_gallery_zoomed":
        analytics.capture("image_gallery_zoomed", outcome.properties);
        break;
      case "image_gallery_failed":
        analytics.capture("image_gallery_failed", outcome.properties);
        break;
    }
  });

  setFilePreviewAnalytics((outcome) => {
    switch (outcome.event) {
      case "file_preview_opened":
        analytics.capture("file_preview_opened", outcome.properties);
        break;
      case "file_preview_failed":
        analytics.capture("file_preview_failed", outcome.properties);
        break;
    }
  });

  const uploadMutationOptions = eq.mutationOptions({
    mutationKey: ["uploadFile"],
    mutationFn: Effect.fnUntraced(function* ({ file, abortSignal }: UploadPayload) {
      const client = yield* APIClient;
      const runtime = yield* Effect.runtime();

      const payload = new FormData();
      payload.append("file", file, sanitizeFileName(file.name));
      const fiber = yield* Effect.fork(client.Files.upload({ payload }));

      abortSignal?.addEventListener("abort", () => {
        Runtime.runFork(runtime)(Fiber.interrupt(fiber));
      });

      return yield* Fiber.join(fiber);
    }),
  });

  const downloadMutationOptions = eq.mutationOptions({
    mutationKey: ["downloadFile"],
    mutationFn: Effect.fnUntraced(function* (key: string) {
      const client = yield* APIClient;
      return yield* client.Files.download({ path: { id: key }, urlParams: {} });
    }),
  });

  const downloadImageMutationOptions = eq.mutationOptions({
    mutationKey: ["downloadImage"],
    mutationFn: Effect.fnUntraced(function* (key: string) {
      const client = yield* APIClient;
      return yield* client.Files.download({ path: { id: key }, urlParams: { variant: "jpeg" } });
    }),
  });

  const copyLinkMutationOptions = eq.mutationOptions({
    mutationKey: ["copyFileLink"],
    mutationFn: Effect.fnUntraced(function* (key: string) {
      const client = yield* APIClient;
      const { shareId, fileName, mimeType } = yield* client.Files.createDownloadLink({
        path: { id: key },
      });
      return {
        shareUrl: `${DASHBOARD_URL}/download/${shareId}/${encodeURIComponent(fileName)}`,
        fileName,
        mimeType,
      };
    }),
  });

  setContext<UploadProviderContext>(UPLOAD_PROVIDER_CONTEXT_KEY, {
    uploadMutationOptions,
    downloadMutationOptions,
    downloadImageMutationOptions,
    copyLinkMutationOptions,
    videoUpload: makeVideoUploadProvider({ runtime: ReintersectClientRuntime }),
  });

  // One stable registry serves normal descendants and the out-of-tree node views
  // that Tiptap mounts with its snapshot of this provider's Svelte contexts.
  setRichContentActionRegistry();

  // Editors snapshot all Svelte contexts so their out-of-tree node views and
  // suggestion popups can use the same application adapters.
  const authContext = useAuthContext();
  const z = useZero();
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const peopleQuery = useZeroQuery(() => queries.people.myPeople());
  const mentionSearches = useZeroQuery(() =>
    queries.searchHistory({ limit: FRECENCY_RECENT_LIMIT, surface: "mentions" }),
  );
  const mentionFrecency = createFrecencyAdapter(() => mentionSearches.current ?? []);
  const memoryExtras = useMemoryExtrasFeature();
  const agentNoun = useAgentNoun();

  const mentionSearchOptions = {
    auth: authContext,
    people: () => peopleQuery.current ?? [],
    circles: () => circlesQuery.current ?? [],
    frecency: mentionFrecency,
    imageResolver: wrapApollo,
    agentConversationsEnabled: () => memoryExtras.current,
  };

  const resolveLink = useResolveMentionLink();

  const customEmoji = new CustomEmojiStore(() => ({ circles: circlesQuery.current ?? [] }));
  customEmoji.onPicked = (record, pickedFrom) =>
    analytics.capture("custom_emoji_picked", {
      picked_from: pickedFrom,
      source: record.teamId ? "circle" : "workspace",
    });
  setCustomEmojiAdapter(customEmoji);

  setAgentBlockAdapter({
    Run: AgentReplyRunBlock,
    Decision: AgentReplyDecisionBlock,
    Chat: AgentReplyChatBlock,
  });

  setMentionAdapter({
    prefetchNavigation: useRichContentNavigationPrefetch,
    conversationMentions: {
      get enabled() {
        return memoryExtras.current;
      },
    },
    getDefaultItems: () => {
      if (
        !(circlesQuery.details && peopleQuery.details) ||
        circlesQuery.incomplete ||
        peopleQuery.incomplete ||
        circlesQuery.stale ||
        peopleQuery.stale
      ) {
        return { items: [], loading: true };
      }

      return {
        items: getDefaultMentionItems({
          circles: circlesQuery.current ?? [],
          imageResolver: wrapApollo,
          people: peopleQuery.current ?? [],
        }),
        loading: false,
      };
    },
    memoryFacts: {
      get enabled() {
        return memoryExtras.current;
      },
      get noun() {
        return agentNoun.lowerPlural;
      },
      onShown: ({ entityKind, factCount }) =>
        analytics.capture("mention_memory_facts_shown", {
          entity_kind: entityKind,
          fact_count: factCount,
        }),
    },
    onMentionInserted: (itemType) => {
      if (itemType !== "agentConversation") return;

      analytics.capture("agent_conversation_mention_inserted");
    },
    resolveLink,
    search: createMentionSearch(mentionSearchOptions),
    instant: createMentionInstant(mentionSearchOptions),
    imageResolver: wrapApollo,
    imageSrcsetResolver: buildAvatarSrcset,
    toolkitLogoResolver: toolkitLogoUrl,
    onSelect: (item, query) => {
      if (item.type === "reintersect") return;

      z.tryMutate(
        mutators.searches.create({
          id: createId(),
          query,
          surface: "mentions",
          createdAt: Date.now(),
          ...Match.value(item.type).pipe(
            Match.when("person", () => ({ type: "member" as const, memberId: item.id })),
            Match.when("circle", () => ({ type: "circle" as const, circleId: item.id })),
            Match.when("post", () => ({ type: "post" as const, postId: item.id })),
            Match.when("agentConversation", () => ({
              type: "agent_conversation" as const,
              agentConversationId: item.id,
            })),
            Match.exhaustive,
          ),
        }),
      );
    },
  });
</script>

{@render children()}
