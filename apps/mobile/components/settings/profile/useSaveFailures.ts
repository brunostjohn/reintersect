import type { MutatorResult } from "@reintersect/database/zero";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { useState } from "react";
import { observeMutation } from "@/lib/optimisticMutation";

export const useSaveFailures = <Field extends string>() => {
  const [failed, setFailed] = useState<ReadonlyArray<Field>>([]);

  const track = (fields: ReadonlyArray<Field>, mutate: () => MutatorResult) => {
    setFailed((current) => Array.difference(current, fields));
    void observeMutation(mutate).confirmed.then((saved) => {
      if (!saved) setFailed((current) => Array.union(current, fields));
    });
  };

  const failure = (field: Field) =>
    Array.contains(failed, field) ? m.settings_user_profile_save_failed() : undefined;

  return { failed, failure, track };
};
