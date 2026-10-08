import { useEffect, useRef } from "react";

const draftOwners = new Map<string, symbol>();

export const useDraftOwnership = (draftKey: string) => {
  const ownerRef = useRef(Symbol(draftKey));
  const mountedRef = useRef(false);

  useEffect(() => {
    const owner = ownerRef.current;
    mountedRef.current = true;
    draftOwners.set(draftKey, owner);
    return () => {
      mountedRef.current = false;
      if (draftOwners.get(draftKey) === owner) draftOwners.delete(draftKey);
    };
  }, [draftKey]);

  return () => mountedRef.current && draftOwners.get(draftKey) === ownerRef.current;
};
