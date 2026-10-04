import { describe, expect, it } from "@effect/vitest";
import { Either, Schema } from "effect";
import {
  ConnectViewCallSchema,
  ConnectViewEventRowSchema,
  ConnectViewOpenedSchema,
} from "./connectView";

const DANA = {
  id: "actor_dana",
  name: "Dana",
  avatarUrl: null,
  kind: "external",
  workspaceName: "Rocicorp",
  peerKind: "reintersect",
};

const CALL_WIRE = {
  id: "call_1",
  postId: "post_1",
  title: "Pricing review",
  status: "ended",
  scheduledFor: null,
  durationMinutes: null,
  timeZone: null,
  startedAt: "2026-10-01T09:00:00.000Z",
  endedAt: "2026-10-01T09:42:00.000Z",
  durationSeconds: 2520,
  workspaceName: "Acme",
  presentCount: 0,
  people: [
    {
      kind: "actor",
      key: "actor_dana",
      present: false,
      joined: true,
      invited: true,
      rsvp: "going",
      handle: "g1",
      actor: DANA,
    },
    {
      kind: "guest",
      key: "guest:participant_2",
      present: false,
      joined: true,
      invited: false,
      rsvp: null,
      handle: "g2",
      name: "Sam",
    },
  ],
  summary: null,
  detached: false,
  joinUrl: null,
  recapPath: null,
};

describe("ConnectViewCallSchema", () => {
  it("decodes a call with an actor and a guest", () => {
    const call = Schema.decodeUnknownSync(ConnectViewCallSchema)(CALL_WIRE);

    expect(call.people.map((person) => person.kind)).toStrictEqual(["actor", "guest"]);
    expect(Schema.encodeSync(ConnectViewCallSchema)(call)).toStrictEqual(CALL_WIRE);
  });

  it("rejects a status the call model does not have", () => {
    expect(
      Either.isLeft(
        Schema.decodeUnknownEither(ConnectViewCallSchema)({ ...CALL_WIRE, status: "missed" }),
      ),
    ).toBe(true);
  });
});

describe("call event rows", () => {
  it("carry the origin call id and the scheduled time", () => {
    const row = Schema.decodeUnknownSync(ConnectViewEventRowSchema)({
      kind: "event",
      id: "event_1",
      sortPath: "0001",
      createdAt: "2026-10-01T09:00:00.000Z",
      actor: DANA,
      eventKind: "callMoved",
      callId: "call_1",
      callScheduledFor: "2026-10-02T09:00:00.000Z",
    });

    expect(row.eventKind).toBe("callMoved");
    expect("callId" in row && row.callId).toBe("call_1");
  });
});

describe("ConnectViewOpenedSchema", () => {
  it("accepts a call open and refuses one without a call id", () => {
    const decode = Schema.decodeUnknownEither(ConnectViewOpenedSchema);

    expect(
      Either.getOrThrow(decode({ kind: "call", postId: "post_1", callId: "call_1" })),
    ).toStrictEqual({ kind: "call", postId: "post_1", callId: "call_1" });
    expect(Either.isLeft(decode({ kind: "call", postId: "post_1", callId: "" }))).toBe(true);
  });
});
