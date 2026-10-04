import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";

export const useCircleConnection = (teamId: () => string | undefined) => {
  const query = useZeroQuery(() => {
    const id = teamId();
    return id === undefined ? undefined : queries.connect.forCircle({ teamId: id });
  });

  const identity = $derived(query.current ? connectIdentity(query.current) : undefined);
  const readOnly = $derived(identity?.readOnly ?? false);

  return {
    get identity() {
      return identity;
    },
    get complete() {
      return query.complete;
    },
    get readOnly() {
      return readOnly;
    },
    get writable() {
      return query.complete && !readOnly;
    },
  };
};
