import { Schema } from "effect";
import { describe, expect, test } from "vitest";
import {
  NotificationDeliveryEnvelopeSchema,
  NotificationDeliverySchema,
  NotificationSchema,
  normalizeNotificationType,
} from "./notification";
import { NotificationKeys } from "./notificationKeys";

const notificationBase = {
  id: "notification-id",
  memberId: "member-id",
  subject: "Test notification",
  body: "Notification body",
  isRead: false,
  isArchived: false,
  isSnoozed: false,
  snoozedUntil: null,
  readAt: null,
  firstSeenAt: null,
  archivedAt: null,
  avatar: null,
  primaryActionLabel: null,
  primaryActionUrl: null,
  secondaryActionLabel: null,
  secondaryActionUrl: null,
  tags: ["circles"],
  deleteKeys: [NotificationKeys.team("team-id")],
  readKeys: [NotificationKeys.team("team-id")],
  data: {},
  redirectUrl: "/circles/test-circle",
  notificationType: "test-notification",
};

const richSubjectDocument = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Party " },
        { type: "customEmoji", attrs: { id: "emoji-id", name: "party" } },
      ],
    },
  ],
};
const richBodyDocument = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "Notification body" }] }],
};

describe("NotificationSchema", () => {
  test("accepts conversation read keys", () => {
    const readKey = NotificationKeys.conversation("member-id");

    expect(readKey).toBe("conversation::member-id");
    expect(
      Schema.decodeUnknownSync(NotificationSchema)({
        ...notificationBase,
        readKeys: [readKey],
        deliveredAt: [],
        createdAt: new Date(),
        updatedAt: new Date(),
      }).readKeys,
    ).toEqual([readKey]);
  });

  test("decodes notification dates from Prisma Date instances", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: [new Date("2026-06-02T19:34:10.924Z")],
      createdAt: new Date("2026-06-02T19:34:11.924Z"),
      updatedAt: new Date("2026-06-02T19:34:12.924Z"),
    });

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded.createdAt.toISOString()).toBe("2026-06-02T19:34:11.924Z");
  });

  test("decodes notification dates from wire date strings", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: ["2026-06-02T19:34:10.924Z"],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.createdAt).toBeInstanceOf(Date);
    expect(decoded.createdAt.toISOString()).toBe("2026-06-02T19:34:11.924Z");
  });

  test("decodes a notification without rich text", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded).not.toHaveProperty("richSubject");
    expect(decoded).not.toHaveProperty("richBody");
  });

  test("preserves null rich text", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      richSubject: null,
      richBody: null,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded).toHaveProperty("richSubject", null);
    expect(decoded).toHaveProperty("richBody", null);
  });

  test("decodes rich text documents", () => {
    const decoded = Schema.decodeUnknownSync(NotificationSchema)({
      ...notificationBase,
      richSubject: richSubjectDocument,
      richBody: richBodyDocument,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.richSubject).toEqual(richSubjectDocument);
    expect(decoded.richBody).toEqual(richBodyDocument);
  });

  test("rejects rich text that is not a document object", () => {
    expect(() =>
      Schema.decodeUnknownSync(NotificationSchema)({
        ...notificationBase,
        richBody: "Notification body",
        deliveredAt: [],
        createdAt: "2026-06-02T19:34:11.924Z",
        updatedAt: "2026-06-02T19:34:12.924Z",
      }),
    ).toThrow(/richBody/u);
  });

  test("encodes notification dates from decoded Date instances", () => {
    const encoded = Schema.encodeSync(NotificationSchema)({
      ...notificationBase,
      deliveredAt: [new Date("2026-06-02T19:34:10.924Z")],
      createdAt: new Date("2026-06-02T19:34:11.924Z"),
      updatedAt: new Date("2026-06-02T19:34:12.924Z"),
    });

    expect(encoded.createdAt).toBe("2026-06-02T19:34:11.924Z");
  });
});

describe("NotificationDeliverySchema", () => {
  test("requires organization routing on a flat notification delivery", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliverySchema)({
      organizationId: "organization-id",
      ...notificationBase,
      deliveredAt: [],
      createdAt: "2026-06-02T19:34:11.924Z",
      updatedAt: "2026-06-02T19:34:12.924Z",
    });

    expect(decoded.organizationId).toBe("organization-id");
    expect(decoded.id).toBe("notification-id");
    expect(Schema.decodeUnknownSync(NotificationSchema)(decoded).id).toBe("notification-id");
  });

  test("rejects deliveries without organization routing", () => {
    expect(() =>
      Schema.decodeUnknownSync(NotificationDeliverySchema)({
        ...notificationBase,
        deliveredAt: [],
        createdAt: "2026-06-02T19:34:11.924Z",
        updatedAt: "2026-06-02T19:34:12.924Z",
      }),
    ).toThrow();
  });
});

describe("notification delivery envelope", () => {
  const delivery = {
    ...notificationBase,
    createdAt: new Date(),
    deliveredAt: [],
    organizationId: "organization-id",
    updatedAt: new Date(),
  };
  const traceContext = {
    sampled: true,
    spanId: "4444444444444444",
    traceId: "44444444444444444444444444444444",
  };

  test("carries a validated trace context across the pub/sub boundary", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)({
      ...delivery,
      traceContext,
    });

    expect(decoded.traceContext).toEqual(traceContext);
  });

  test("accepts a publisher that sent no trace context", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)(delivery);

    expect(decoded.traceContext).toBeUndefined();
  });

  test("rejects a forged trace context rather than linking to it", () => {
    const forged = [
      { ...traceContext, traceId: "private-untrusted-value" },
      { ...traceContext, traceId: "0".repeat(32) },
      { ...traceContext, spanId: "0".repeat(16) },
    ];

    expect(Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)(delivery)).toBeDefined();

    for (const candidate of forged) {
      expect(() =>
        Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)({
          ...delivery,
          traceContext: candidate,
        }),
      ).toThrow(/traceContext/u);
    }
  });

  test("round-trips a rich text document through the envelope", () => {
    const envelope = Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)({
      ...delivery,
      richSubject: richSubjectDocument,
      richBody: richBodyDocument,
      traceContext,
    });
    const encoded = Schema.encodeSync(NotificationDeliveryEnvelopeSchema)(envelope);
    const decoded = Schema.decodeUnknownSync(NotificationDeliveryEnvelopeSchema)(
      JSON.parse(JSON.stringify(encoded)),
    );

    expect(encoded.richSubject).toEqual(richSubjectDocument);
    expect(decoded.richSubject).toEqual(richSubjectDocument);
    expect(decoded.richBody).toEqual(richBodyDocument);
  });

  test("keeps the trace context out of the schema clients receive", () => {
    const decoded = Schema.decodeUnknownSync(NotificationDeliverySchema)({
      ...delivery,
      traceContext,
    });

    expect(decoded).not.toHaveProperty("traceContext");
  });
});

describe("normalizeNotificationType", () => {
  test("keeps the app stream activity type", () => {
    expect(normalizeNotificationType("app-stream-activity")).toBe("app-stream-activity");
  });

  test("normalizes an unregistered type to unknown", () => {
    expect(normalizeNotificationType("app-stream-something")).toBe("unknown");
  });
});
