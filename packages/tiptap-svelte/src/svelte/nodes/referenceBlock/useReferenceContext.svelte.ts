import { referenceContextKey, useReferenceHost } from "./referenceHost";

export const useReferenceContext = (externalRef: () => string | undefined) => {
  const host = useReferenceHost();
  const row = $derived.by(() => {
    const current = host();
    const ref = externalRef();
    if (!current || ref === undefined) return undefined;

    return current.contexts().get(referenceContextKey(current.hostKey, ref));
  });

  return {
    get row() {
      return row;
    },
  };
};
