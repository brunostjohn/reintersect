<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { Snippet } from "svelte";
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
  import { queries } from "@reintersect/zero";
  import { useZero } from "@reintersect/zero-svelte";
  import { Effect, Fiber, Runtime } from "effect";
  import { setContext } from "svelte";
  import { analytics } from "$lib/analytics";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { useExternalReferences } from "$lib/externalReferences/useExternalReferences";
  import { getDefaultMentionItems } from "$lib/mentions/defaultMentionItems";
  import { parseMentionLink, resolveCachedOrComplete } from "$lib/mentions/mentionLinks";
  import { createMentionSearch } from "$lib/mentions/searchMentions";
  import { sanitizeFileName } from "$lib/sanitizeFileName";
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
      return yield* client.Files.download({ path: { id: key } });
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
    resolveLink,
    search: createMentionSearch(authContext),
    imageResolver: wrapApollo,
  });
</script>

{@render children()}
