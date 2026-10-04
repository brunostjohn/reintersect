import { m } from "@reintersect/copy/messages";
import { ExternalReferenceRateLimited } from "@reintersect/effect/schema/externalReferences";
import { Schema } from "effect";
import { useInterval, watch } from "runed";

export const REFERENCE_DENIED_TAGS: ReadonlySet<unknown> = new Set([
  "ExternalReferenceInvalidTarget",
  "ExternalReferenceNotFound",
  "ExternalReferenceWorkspaceMismatch",
]);

export const useReferenceCooldown = (getError: () => unknown) => {
  const rateLimit = $derived.by(() => {
    const error = getError();
    return Schema.is(ExternalReferenceRateLimited)(error) ? error : undefined;
  });
  let now = $state(Date.now());
  const seconds = $derived(Math.max(0, Math.ceil(((rateLimit?.retryAt ?? now) - now) / 1000)));
  const interval = useInterval(1000, {
    immediate: false,
    callback: () => {
      now = Date.now();
      if (!rateLimit || rateLimit.retryAt <= now) interval.pause();
    },
  });

  watch(
    () => rateLimit?.retryAt,
    (retryAt) => {
      now = Date.now();
      if (retryAt !== undefined && retryAt > now) interval.resume();
      else interval.pause();
    },
  );

  return {
    get active() {
      return seconds > 0;
    },
    get message() {
      if (!rateLimit) return undefined;
      if (seconds === 0) return m.editor_references_cooldown_ready();

      return m.editor_references_cooldown_wait({ count: seconds });
    },
  };
};
