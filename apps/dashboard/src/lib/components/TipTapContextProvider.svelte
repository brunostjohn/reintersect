<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    setMentionAdapter,
    setRichContentActionRegistry,
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "@reintersect/tiptap-svelte";
  import { queries } from "@reintersect/zero";
  import { Effect, Fiber, Runtime } from "effect";
  import { setContext } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { DASHBOARD_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { getDefaultMentionItems } from "$lib/mentions/defaultMentionItems";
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
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const peopleQuery = useZeroQuery(() => queries.people.myPeople());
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
    search: createMentionSearch(authContext),
    imageResolver: wrapApollo,
  });
</script>

{@render children()}
