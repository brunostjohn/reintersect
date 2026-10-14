import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { deriveConnectKey, shareUrl } from "@reintersect/effect/utils";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { messageViewUrl, outgoingViewUrl, withUrlSearch } from "#connect/messages/links";

const CONVERSATION_URL = "https://shared.reintersect.test/connect/conn_1/key_1/c/post_1";
const MESSAGE_URL =
  "https://shared.reintersect.test/connect/conn_1/key_1?message=message_1#chat-message_1";

const CONNECTION = {
  id: "conn_1",
  hostPeerId: "peer_host",
  createdByMemberId: "member_1",
  linkNonce: "nonce",
};

const KEY = deriveConnectKey({ nonce: CONNECTION.linkNonce, connectionId: CONNECTION.id });

const viewerUrl = (path: string) =>
  new URL(`/connect/conn_1/${encodeURIComponent(KEY)}${path}`, shareUrl).toString();

interface PrismaStubOptions {
  readonly object: { readonly id: string } | null;
  readonly copy: { readonly commentId: string | null; readonly state: string } | null;
}

const prismaStub = ({ object, copy }: PrismaStubOptions) => {
  const findObject = vi.fn((_args: unknown) =>
    Effect.succeed(object === null ? null : { ...object, retractedAt: null, rootObjectId: null }),
  );
  const findCopy = vi.fn((_args: unknown) =>
    Effect.succeed(
      copy === null ? null : { id: "replica_1", postId: null, contentHash: null, ...copy },
    ),
  );

  return {
    findObject,
    findCopy,
    layer: Layer.succeed(PrismaService, {
      connectObject: { findUnique: findObject },
      connectReplica: { findUnique: findCopy },
    } as never),
  };
};

describe("withUrlSearch", () => {
  it("reads the same as appending to a link with no query", () => {
    expect(withUrlSearch(CONVERSATION_URL, "?video=file_1&t=12")).toBe(
      `${CONVERSATION_URL}?video=file_1&t=12`,
    );
  });

  it("keeps the query and the fragment a message link already carries", () => {
    expect(withUrlSearch(MESSAGE_URL, "?video=file_1&t=12")).toBe(
      "https://shared.reintersect.test/connect/conn_1/key_1?video=file_1&t=12&message=message_1#chat-message_1",
    );
  });
});

describe("messageViewUrl", () => {
  it("names the message in the query and the fragment of the circle's link", () => {
    const connection = { id: "conn_1", linkNonce: "nonce" };
    const key = deriveConnectKey({ nonce: connection.linkNonce, connectionId: connection.id });

    expect(messageViewUrl({ connection, messageId: "message_1" })).toBe(
      new URL(
        `/connect/conn_1/${encodeURIComponent(key)}?message=message_1#chat-message_1`,
        shareUrl,
      ).toString(),
    );
  });
});

describe("outgoingViewUrl", () => {
  it.effect("opens a chat message from the host on that message, with no lookup", () => {
    const stub = prismaStub({ object: null, copy: null });

    return Effect.gen(function* () {
      const url = yield* outgoingViewUrl({
        connection: CONNECTION,
        sourcePeerId: CONNECTION.hostPeerId,
        outgoing: { kind: "message", originRowId: "message_1", rootPostId: null },
      });

      expect(url).toBe(viewerUrl("?message=message_1#chat-message_1"));
      expect(stub.findObject).not.toHaveBeenCalled();
      expect(stub.findCopy).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("opens a message from another workspace on the host's copy of it", () => {
    const stub = prismaStub({
      object: { id: "object_1" },
      copy: { commentId: "message_host", state: "live" },
    });

    return Effect.gen(function* () {
      const url = yield* outgoingViewUrl({
        connection: CONNECTION,
        sourcePeerId: "peer_guest",
        outgoing: { kind: "message", originRowId: "message_guest", rootPostId: null },
      });

      expect(url).toBe(viewerUrl("?message=message_host#chat-message_host"));
      expect(stub.findObject).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            originPeerId_originRowId: { originPeerId: "peer_guest", originRowId: "message_guest" },
          },
        }),
      );
      expect(stub.findCopy).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { objectId_peerId: { objectId: "object_1", peerId: "peer_host" } },
        }),
      );
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("opens the circle while the host's copy of the message isn't there yet", () => {
    const stub = prismaStub({ object: { id: "object_1" }, copy: null });

    return Effect.gen(function* () {
      const url = yield* outgoingViewUrl({
        connection: CONNECTION,
        sourcePeerId: "peer_guest",
        outgoing: { kind: "message", originRowId: "message_guest", rootPostId: null },
      });

      expect(url).toBe(viewerUrl(""));
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("opens the circle when the host's copy of the message was taken back", () => {
    const stub = prismaStub({
      object: { id: "object_1" },
      copy: { commentId: "message_host", state: "retracted" },
    });

    return Effect.gen(function* () {
      const url = yield* outgoingViewUrl({
        connection: CONNECTION,
        sourcePeerId: "peer_guest",
        outgoing: { kind: "message", originRowId: "message_guest", rootPostId: null },
      });

      expect(url).toBe(viewerUrl(""));
    }).pipe(Effect.provide(stub.layer));
  });

  it.effect("opens a conversation from the host on its own page", () => {
    const stub = prismaStub({ object: null, copy: null });

    return Effect.gen(function* () {
      const url = yield* outgoingViewUrl({
        connection: CONNECTION,
        sourcePeerId: CONNECTION.hostPeerId,
        outgoing: { kind: "post", originRowId: "post_1", rootPostId: "post_1" },
      });

      expect(url).toBe(viewerUrl("/c/post_1"));
      expect(stub.findObject).not.toHaveBeenCalled();
    }).pipe(Effect.provide(stub.layer));
  });
});
