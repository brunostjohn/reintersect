import {
  GENERATION_REQUEST_STALE_MS,
  type GenerationLifecycleFields,
  isGenerationActive,
} from "@reintersect/zero/mutations";
import { useEffect, useState } from "react";

export const generationStaleAt = (conversation: GenerationLifecycleFields | undefined) =>
  conversation === undefined ||
  conversation.ongoingStreamId !== null ||
  conversation.generationRequestedAt === null
    ? null
    : conversation.generationRequestedAt + GENERATION_REQUEST_STALE_MS;

export const useGenerationActive = (conversation: GenerationLifecycleFields | undefined) => {
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const staleAt = generationStaleAt(conversation);

  useEffect(() => {
    if (staleAt === null || checkedAt >= staleAt) return;

    const timer = setTimeout(
      () => setCheckedAt(Math.max(Date.now(), staleAt)),
      staleAt - Date.now(),
    );

    return () => clearTimeout(timer);
  }, [staleAt, checkedAt]);

  return conversation === undefined ? false : isGenerationActive(conversation, checkedAt);
};
