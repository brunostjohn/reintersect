import { m } from "@reintersect/copy/messages";
import { copyTextToClipboard } from "@reintersect/ui";
import { Effect } from "effect";
import { toast } from "svelte-sonner";
import { eq } from "$lib/effect";
import { ConnectRPCClient } from "./connectRpc";

interface ReadOnlyLinkQueryOptions {
  readonly connectionId: string;
  readonly enabled: boolean;
}

export const readOnlyLinkQueryOptions = ({ connectionId, enabled }: ReadOnlyLinkQueryOptions) =>
  eq.queryOptions({
    queryKey: ["connect", "readOnlyLink", connectionId],
    enabled,
    queryFn: () =>
      Effect.gen(function* () {
        const client = yield* ConnectRPCClient;

        return yield* client.GetReadOnlyLink({ connectionId });
      }).pipe(Effect.provide(ConnectRPCClient.Default)),
  });

export const copyReadOnlyLink = (url: string) =>
  copyTextToClipboard(url).catch(() => {
    toast.error(m.connect_settings_copy_failed());
  });
