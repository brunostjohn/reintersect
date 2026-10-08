const EPOCH_SECONDS_TO_MS = 1000;
const CONTEXT_SEPARATOR = " · ";

export const fromEpochSeconds = (seconds: number) => seconds * EPOCH_SECONDS_TO_MS;

export const shortDate = (timestampMs: number) => {
  const date = new Date(timestampMs);
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() !== new Date().getFullYear() && { year: "numeric" }),
  });
};

export const joinContext = (parts: ReadonlyArray<string | null | undefined>) => {
  const context = parts.filter((part) => part !== undefined && part !== null && part !== "");
  return context.length === 0 ? undefined : context.join(CONTEXT_SEPARATOR);
};

export const circleLabel = (circle: { emoji?: string | null; name: string } | undefined) =>
  circle === undefined ? undefined : [circle.emoji, circle.name].filter(Boolean).join(" ");
