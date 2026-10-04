import type { AddConnectionRequest } from "./types";

export const useConnectRequest = () => {
  let open = $state(false);
  let target = $state<AddConnectionRequest>();

  const onOpenChange = (next: boolean) => {
    open = next;
  };

  return {
    request: (connectionId: string | undefined) => {
      target = { connectionId };
      open = true;
    },
    get dialogProps() {
      return target && { open, connectionId: target.connectionId, onOpenChange };
    },
  };
};
