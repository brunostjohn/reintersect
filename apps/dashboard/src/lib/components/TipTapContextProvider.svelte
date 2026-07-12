<script lang="ts">
  import type { Snippet } from "svelte";
  import {
    setMentionAdapter,
    UPLOAD_PROVIDER_CONTEXT_KEY,
    type UploadProviderContext,
  } from "@reintersect/tiptap/svelte";
  import { Effect, Fiber } from "effect";
  import { setContext } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import MentionDetails from "$lib/components/mentions/MentionDetails.svelte";
  import MentionVisual from "$lib/components/mentions/MentionVisual.svelte";
  import { DASHBOARD_URL } from "$lib/constants";
  import { APIClient, eq } from "$lib/effect";
  import { createMentionSearch } from "$lib/mentions/searchMentions";
  import { sanitizeFileName } from "$lib/sanitizeFileName";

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
      const payload = new FormData();
      payload.append("file", file, sanitizeFileName(file.name));
      const fiber = yield* Effect.fork(client.Files.upload({ payload }));

      abortSignal?.addEventListener("abort", () => {
        Effect.runFork(Fiber.interrupt(fiber));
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

  // Editors snapshot all Svelte contexts so their out-of-tree node views and
  // suggestion popups can use the same application adapters.
  const authContext = useAuthContext();
  setMentionAdapter({
    search: createMentionSearch(authContext),
    details: MentionDetails,
    visual: MentionVisual,
    get highlightedPersonId() {
      return authContext.memberId;
    },
  });
</script>

{@render children()}
