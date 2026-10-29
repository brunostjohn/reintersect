<script lang="ts">
  import type { HocuspocusSocketProps } from "./types";
  import { HocuspocusProviderWebsocket } from "@hocuspocus/provider";
  import { onDestroy, untrack } from "svelte";
  import { setHocuspocusSocketContext } from "./context";

  const { children, options, url, websocketProvider }: HocuspocusSocketProps = $props();

  const ownedSocket = untrack(() => {
    if ((url === undefined) === (websocketProvider === undefined)) {
      throw new Error("HocuspocusSocket takes exactly one of url or websocketProvider.");
    }

    return url === undefined ? undefined : new HocuspocusProviderWebsocket({ ...options, url });
  });

  setHocuspocusSocketContext({
    get current() {
      const socket = websocketProvider ?? ownedSocket;

      if (!socket) throw new Error("HocuspocusSocket lost its websocketProvider.");

      return socket;
    },
  });

  onDestroy(() => ownedSocket?.destroy());
</script>

{@render children()}
