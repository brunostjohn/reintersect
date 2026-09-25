import { createMutation } from "@tanstack/svelte-query";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { eq, ReintersectClientRuntime } from "$lib/effect";
import { getAppStreamUrl } from "./appStreamApi";
import { writePendingUrlToClipboard } from "./appStreamClipboard";

export const useCopyAppStreamUrl = (getSlug: () => string) => {
  const mutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: (copying: Promise<void>) => Effect.tryPromise(() => copying),
      onSuccess: () => {
        toast.success("URL copied");
      },
      onError: () => {
        toast.error("Couldn't copy the URL");
      },
    }),
  );

  return {
    copy: (streamId: string) =>
      mutation.mutate(
        writePendingUrlToClipboard(
          ReintersectClientRuntime.runPromise(getAppStreamUrl({ slug: getSlug(), streamId })),
        ),
      ),
    get isPending() {
      return mutation.isPending;
    },
  };
};
