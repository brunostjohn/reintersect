import { m } from "@reintersect/copy/messages";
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
        toast.success(m.settings_circle_apps_url_copied());
      },
      onError: () => {
        toast.error(m.settings_circle_apps_copy_url_failed());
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
