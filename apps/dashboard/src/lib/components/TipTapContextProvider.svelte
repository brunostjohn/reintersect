<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
  import { createId } from "@paralleldrive/cuid2";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { MentionIdSchema, makeMentionNode } from "@reintersect/tiptap/isomorphic";
  import {
    contentToPlainText,
    type MentionLinkResolver,
    setMentionAdapter,
    setRichContentActionRegistry,
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "@reintersect/tiptap-svelte";
  import { setImageGalleryAnalytics } from "@reintersect/ui/image-gallery";
  import { mutators, queries } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { Effect, Fiber, Match, Runtime } from "effect";
  import { setContext } from "svelte";
  import { analytics } from "$lib/analytics";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useExternalReferences } from "$lib/externalReferences/useExternalReferences";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { getDefaultMentionItems } from "$lib/mentions/defaultMentionItems";
  import { parseMentionLink, resolveCachedOrComplete } from "$lib/mentions/mentionLinks";
  import { createMentionInstant, createMentionSearch } from "$lib/mentions/searchMentions";
  import { useAgentNoun } from "$lib/preferences";
  import { sanitizeFileName } from "$lib/sanitizeFileName";
  import { createFrecencyAdapter, FRECENCY_RECENT_LIMIT } from "$lib/search/frecency.svelte";
  import { useImageLinkPaste } from "$lib/useImageLinkPaste";
  import { wrapApollo } from "$lib/utils";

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

  const resolveLink: MentionLinkResolver = (url) => {
    const target = parseMentionLink(url, [DASHBOARD_URL, "https://app.reintersect.com"]);
    const zero = z.current;
    if (!(target && zero)) return;

    if (target.kind === "person") {
      if (target.personId === authContext.memberId) return;

      const query = queries.people.person({ memberId: target.personId });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (person) => {
          const text = userDisplayName(person?.user, "").trim();
          if (!(person && text)) return;
          return makeMentionNode({
            id: MentionIdSchema.make(person.id),
            itemType: "person",
            text,
          });
        },
      });
    }

    if (target.kind === "circle") {
      const query = queries.circles.findBySlug({ teamSlug: target.teamSlug });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (circle) => {
          if (!circle) return;
          return makeMentionNode({
            id: MentionIdSchema.make(circle.id),
            itemType: "circle",
            text: circle.name,
            emoji: circle.emoji ?? null,
          });
        },
      });
    }

    if (target.kind === "agentConversation") {
      const query = queries.ai.conversation({ id: target.conversationId });
      return resolveCachedOrComplete({
        read: (options) => zero.run(query, options),
        resolve: (conversation) => {
          if (!conversation) return;

          return makeMentionNode({
            id: MentionIdSchema.make(conversation.id),
            itemType: "agentConversation",
            text: conversation.title ?? "Untitled conversation",
            contextLabel: null,
          });
        },
      });
    }

    const query = queries.posts.reference({ postId: target.postId });
    return resolveCachedOrComplete({
      read: (options) => zero.run(query, options),
      resolve: (post) => {
        if (!post?.team) return;

        const text = post.title
          ? contentToPlainText(post.title as JSONContent, "title") || "Untitled post"
          : "Untitled post";
        return makeMentionNode({
          id: MentionIdSchema.make(post.id),
          itemType: "post",
          text,
          emoji: post.team.emoji ?? null,
          contextLabel: post.team.name,
        });
      },
    });
  };

  setMentionAdapter({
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
    onSelect: (item, query) => {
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
