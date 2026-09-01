import { Array } from "effect";
import {
  type PostHogContentPart,
  type PostHogMessage,
  safeJson,
  textPart,
} from "#services/aiObservability/messages/postHog";

export const MAX_STRING_BYTES = 200_000;
export const GENERATION_INPUT_BUDGET_BYTES = 2_000_000;
export const GENERATION_OUTPUT_BUDGET_BYTES = 1_000_000;
export const STATE_BUDGET_BYTES = 200_000;
export const TRUNCATED_MARKER = "... [truncated]";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: false });

const DATA_URL_PATTERN = /data:([a-z0-9.+/-]+);base64,[a-z0-9+/=]+/giu;
const LONG_BASE64_PATTERN = /(?<![a-z0-9+/=])[a-z0-9+/]{2048,}={0,2}(?![a-z0-9+/=])/giu;
const BASE64_PLACEHOLDER = "[base64 data redacted]";
const REMOVED_MESSAGES_ROLE = "user";

export const utf8ByteLength = (value: string): number => encoder.encode(value).byteLength;

export const truncateString = (value: string, maxBytes: number = MAX_STRING_BYTES): string => {
  const bytes = encoder.encode(value);
  if (bytes.byteLength <= maxBytes) return value;

  const head = decoder.decode(bytes.subarray(0, maxBytes)).replace(/�+$/u, "");
  return `${head}${TRUNCATED_MARKER}`;
};

export const redactBinaryString = (value: string): string =>
  value
    .replace(DATA_URL_PATTERN, (_match, mediaType: string) => `[base64 ${mediaType} redacted]`)
    .replace(LONG_BASE64_PATTERN, BASE64_PLACEHOLDER);

export const boundString = (value: string, maxBytes: number = MAX_STRING_BYTES): string =>
  truncateString(redactBinaryString(value), maxBytes);

const isBinary = (value: unknown): value is ArrayBufferView | ArrayBuffer =>
  ArrayBuffer.isView(value) || value instanceof ArrayBuffer;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype;

export const redactDeep = (value: unknown): unknown => {
  if (typeof value === "string") return boundString(value);
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (isBinary(value)) return BASE64_PLACEHOLDER;
  if (globalThis.Array.isArray(value)) return value.map(redactDeep);
  if (isPlainObject(value)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, redactDeep(entry)]),
    );
  }
  return value;
};

const boundArguments = (value: unknown): unknown => {
  const redacted = redactDeep(value);
  const json = safeJson(redacted);
  return utf8ByteLength(json) <= MAX_STRING_BYTES ? redacted : truncateString(json);
};

const truncatePart = (part: PostHogContentPart): PostHogContentPart => {
  if (part.type === "text") return textPart(boundString(part.text));
  if (part.type === "image") {
    return part.image.startsWith("data:") ? textPart("[image redacted]") : part;
  }
  return {
    ...part,
    function: { name: part.function.name, arguments: boundArguments(part.function.arguments) },
  };
};

export const truncateMessage = (message: PostHogMessage): PostHogMessage => ({
  ...message,
  content:
    typeof message.content === "string"
      ? boundString(message.content)
      : message.content.map(truncatePart),
});

const removedMessagesNote = (count: number): PostHogMessage => ({
  role: REMOVED_MESSAGES_ROLE,
  content: `[${count} message(s) removed due to size limit]`,
});

const serializedBytes = (message: PostHogMessage): number => utf8ByteLength(safeJson(message)) + 1;

const sum = (sizes: ReadonlyArray<number>): number =>
  sizes.reduce((total, size) => total + size, 0);

export const fitMessagesToBudget = (
  messages: ReadonlyArray<PostHogMessage>,
  budgetBytes: number,
): ReadonlyArray<PostHogMessage> => {
  const bounded = messages.map(truncateMessage);
  const sizes = bounded.map(serializedBytes);
  if (sum(sizes) <= budgetBytes) return bounded;

  const [system, rest] = Array.span(bounded, (message) => message.role === "system");
  const restSizes = rest.map(serializedBytes);
  const available =
    budgetBytes -
    sum(system.map(serializedBytes)) -
    serializedBytes(removedMessagesNote(rest.length));
  const kept = restSizes.reduceRight(
    (state, size) =>
      state.bytes + size <= available
        ? { bytes: state.bytes + size, count: state.count + 1 }
        : { bytes: Number.POSITIVE_INFINITY, count: state.count },
    { bytes: 0, count: 0 },
  ).count;
  const removed = rest.length - kept;

  return [...system, removedMessagesNote(removed), ...rest.slice(removed)];
};

export const boundedState = (value: unknown, budgetBytes: number = STATE_BUDGET_BYTES): unknown => {
  if (value === undefined) return undefined;

  const redacted = redactDeep(value);
  const json = safeJson(redacted);
  return utf8ByteLength(json) <= budgetBytes ? redacted : truncateString(json, budgetBytes);
};
