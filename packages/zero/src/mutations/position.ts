import { generateKeyBetween } from "jittered-fractional-indexing";

const DETERMINISTIC_KEY = { jitterBits: 0 } as const;

export const isValidPositionKey = (key: string) => {
  try {
    generateKeyBetween(key, null, DETERMINISTIC_KEY);

    return true;
  } catch {
    return false;
  }
};

export const positionBound = (key: string | null | undefined) =>
  key != null && isValidPositionKey(key) ? key : null;

export const deterministicKeyBetween = (before: string | null, after: string | null) =>
  generateKeyBetween(before, after, DETERMINISTIC_KEY);

export const resolveAppendPosition = (last: string | null, candidate: string) => {
  const bound = positionBound(last);

  return isValidPositionKey(candidate) && (bound === null || candidate > bound)
    ? candidate
    : generateKeyBetween(bound, null, DETERMINISTIC_KEY);
};

export const resolveBetweenPosition = (
  before: string | null,
  after: string | null,
  candidate: string,
) => {
  const lowerBound = positionBound(before);
  const upperBound = positionBound(after);
  const inverted = lowerBound !== null && upperBound !== null && lowerBound >= upperBound;
  const bounds = inverted
    ? { before: null, after: upperBound }
    : { before: lowerBound, after: upperBound };

  return isValidPositionKey(candidate) &&
    (bounds.before === null || candidate > bounds.before) &&
    (bounds.after === null || candidate < bounds.after)
    ? candidate
    : generateKeyBetween(bounds.before, bounds.after, DETERMINISTIC_KEY);
};
