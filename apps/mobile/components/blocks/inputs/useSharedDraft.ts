import { useState } from "react";

interface Draft<Value> {
  readonly revision: number;
  readonly value: Value;
}

export const useSharedDraft = <Value>(revision: number | undefined) => {
  const [draft, setDraft] = useState<Draft<Value>>();

  return {
    current: draft !== undefined && draft.revision === revision ? draft.value : undefined,
    set: (value: Value) => setDraft(revision === undefined ? undefined : { revision, value }),
    clear: () => setDraft(undefined),
  };
};
