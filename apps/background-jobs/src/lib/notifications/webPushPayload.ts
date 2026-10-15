import type { NotificationDeliveryEncoded } from "@reintersect/effect/schema";
import { Struct } from "effect";
import { stringify } from "superjson";

const MAX_PUSH_SERVICE_PAYLOAD_BYTES = 4096;
const AES128GCM_HEADER_BYTES = 86;
const MINIMUM_PADDING_DELIMITER_BYTES = 1;
const AES128GCM_AUTHENTICATION_TAG_BYTES = 16;

// RFC 8291 section 4 derives the portable plaintext limit by subtracting the
// aes128gcm framing overhead from the 4096-byte push-service payload limit.
export const MAX_WEB_PUSH_PLAINTEXT_BYTES =
  MAX_PUSH_SERVICE_PAYLOAD_BYTES -
  AES128GCM_HEADER_BYTES -
  MINIMUM_PADDING_DELIMITER_BYTES -
  AES128GCM_AUTHENTICATION_TAG_BYTES;

interface SerializeWebPushPayloadOptions {
  readonly delivery: NotificationDeliveryEncoded;
  readonly dismissedNotificationIds: ReadonlyArray<string>;
}

interface FindLongestPrefixOptions {
  readonly characters: ReadonlyArray<string>;
  readonly maximum: number;
  readonly minimum: number;
  readonly serialize: (value: string) => string;
}

const TEXT_ENCODER = new TextEncoder();
const TRUNCATION_MARK = "…";

const payloadSize = (payload: string) => TEXT_ENCODER.encode(payload).byteLength;

const fitsWebPush = (payload: string) => payloadSize(payload) <= MAX_WEB_PUSH_PLAINTEXT_BYTES;

const findLongestPrefix = ({
  characters,
  maximum,
  minimum,
  serialize,
}: FindLongestPrefixOptions): number => {
  if (minimum > maximum) return maximum;

  const middle = Math.floor((minimum + maximum) / 2);
  const payload = serialize(`${characters.slice(0, middle).join("")}${TRUNCATION_MARK}`);

  return fitsWebPush(payload)
    ? findLongestPrefix({ characters, maximum, minimum: middle + 1, serialize })
    : findLongestPrefix({ characters, maximum: middle - 1, minimum, serialize });
};

const serializeEnvelope = ({
  delivery,
  dismissedNotificationIds,
}: SerializeWebPushPayloadOptions) =>
  stringify({
    type: "newNotification",
    data: delivery,
    ...(dismissedNotificationIds.length === 0 ? {} : { dismissedNotificationIds }),
  });

const truncateBody = ({ delivery, dismissedNotificationIds }: SerializeWebPushPayloadOptions) => {
  const characters = Array.from(delivery.body);
  const serialize = (body: string) =>
    serializeEnvelope({
      delivery: { ...delivery, body },
      dismissedNotificationIds,
    });
  const prefixLength = findLongestPrefix({
    characters,
    maximum: characters.length - 1,
    minimum: 0,
    serialize,
  });

  if (prefixLength >= 0)
    return serialize(`${characters.slice(0, prefixLength).join("")}${TRUNCATION_MARK}`);

  const payload = serialize("");
  return fitsWebPush(payload) ? payload : undefined;
};

const truncateSubject = ({
  delivery,
  dismissedNotificationIds,
}: SerializeWebPushPayloadOptions) => {
  if (typeof delivery.subject !== "string") return undefined;

  const characters = Array.from(delivery.subject);
  const serialize = (subject: string) =>
    serializeEnvelope({
      delivery: { ...delivery, body: "", subject },
      dismissedNotificationIds,
    });
  const prefixLength = findLongestPrefix({
    characters,
    maximum: characters.length - 1,
    minimum: 0,
    serialize,
  });

  if (prefixLength >= 0)
    return serialize(`${characters.slice(0, prefixLength).join("")}${TRUNCATION_MARK}`);

  const payload = serialize("");
  return fitsWebPush(payload) ? payload : undefined;
};

export const serializeWebPushPayload = ({
  delivery,
  dismissedNotificationIds,
}: SerializeWebPushPayloadOptions) => {
  const plainTextOptions = {
    delivery: {
      ...Struct.omit(delivery, "richSubject", "richBody"),
      deleteKeys: [],
      readKeys: [],
    },
    dismissedNotificationIds,
  };
  const payload = serializeEnvelope(plainTextOptions);
  if (fitsWebPush(payload)) return payload;

  return truncateBody(plainTextOptions) ?? truncateSubject(plainTextOptions);
};
