<script lang="ts">
  import type { HocuspocusRoomProps } from "./types";
  import { HocuspocusProvider } from "@hocuspocus/provider";
  import { untrack } from "svelte";
  import { getHocuspocusSocketContext, setHocuspocusRoomContext } from "./context";
  import { RoomState } from "./roomState.svelte";

  const {
    children,
    document: doc,
    flushDelay,
    name,
    onAuthenticationFailed,
    onStateless,
    onStatus,
    onSynced,
    sessionAwareness,
    token,
  }: HocuspocusRoomProps = $props();

  const socket = getHocuspocusSocketContext();

  const resolveToken = () => (typeof token === "function" ? token() : (token ?? ""));

  const provider = $derived(
    new HocuspocusProvider({
      name,
      document: doc,
      websocketProvider: socket.current,
      flushDelay: untrack(() => flushDelay),
      sessionAwareness: untrack(() => sessionAwareness),
      token: () => Promise.resolve(untrack(resolveToken)),
      onAuthenticationFailed: (data) => untrack(() => onAuthenticationFailed?.(data)),
      onStateless: (data) => untrack(() => onStateless?.(data)),
      onStatus: (data) => untrack(() => onStatus?.(data)),
      onSynced: (data) => untrack(() => onSynced?.(data)),
    }),
  );

  setHocuspocusRoomContext(new RoomState({ provider: () => provider }));

  $effect(() => {
    const current = provider;

    untrack(() => current.attach());

    return () => current.destroy();
  });
</script>

{@render children()}
