import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";
import { afterNavigate, replaceState } from "$app/navigation";
import { page } from "$app/state";
import { callbackFailureMessage, connectionLabelForSlug } from "./connectionCallback";

export interface ConnectionCallbackHooks {
  readonly onConnected?: (slug: string) => void;
  readonly onFailed?: (message: string) => void;
}

export const useConnectionCallbackToasts = ({
  onConnected,
  onFailed,
}: ConnectionCallbackHooks = {}) => {
  afterNavigate((navigation) => {
    const to = navigation?.to;
    if (!to) return;

    const connected = to.url.searchParams.get("connected");
    const reason = to.url.searchParams.get("reason");
    const provider = to.url.searchParams.get("provider");

    if (connected === null && reason === null) return;

    if (connected !== null) {
      toast.success(m.connections_callback_connected({ app: connectionLabelForSlug(connected) }));
      onConnected?.(connected);
    }

    if (reason !== null) {
      const message = callbackFailureMessage(reason, provider);

      toast.error(message);
      onFailed?.(message);
    }

    const replacementUrl = new URL(to.url);
    replacementUrl.searchParams.delete("connected");
    replacementUrl.searchParams.delete("reason");
    replacementUrl.searchParams.delete("provider");

    replaceState(replacementUrl, page.state);
  });
};
