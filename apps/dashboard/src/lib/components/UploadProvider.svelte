<script lang="ts">
  import { Effect, Fiber } from "effect";
  import { setContext } from "svelte";
  import { APIClient, eq } from "$lib/effect";
  import { sanitizeFileName } from "$lib/sanitizeFileName";

  const { children } = $props();

  interface UploadPayload {
    file: File;
    abortSignal?: AbortSignal;
  }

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
      const response = yield* client.Files.download({
        path: { id: key },
      });
      return response;
    }),
  });

  setContext("uploadProvider", {
    uploadMutationOptions,
    downloadMutationOptions,
  });
</script>

{@render children?.()}
