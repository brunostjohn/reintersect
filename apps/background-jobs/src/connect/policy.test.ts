import type { ConnectOp } from "@reintersect/database/generatedClient";
import type { PolicySource } from "#connect/policy";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { DeliveryDecision, deliveryPolicy } from "#connect/policy";

const SOURCE_PEER_ID = "peer-source";

interface RelayCase {
  readonly op: ConnectOp;
  readonly originPeerId: string;
  readonly targetPeerId?: string;
}

const source = (overrides: Partial<PolicySource> = {}): Option.Option<PolicySource> =>
  Option.some({
    internal: false,
    rootAppStreamId: null,
    authorKind: "member",
    rootAuthorKind: "member",
    registeredOriginPeerId: Option.none(),
    ...overrides,
  });

describe("deliveryPolicy", () => {
  it("applies an ordinary member post or reply", () => {
    expect(
      deliveryPolicy({
        op: "insert",
        objectKind: "post",
        sourcePeerId: SOURCE_PEER_ID,
        source: source(),
      }),
    ).toEqual(DeliveryDecision.apply());
    expect(
      deliveryPolicy({
        op: "backfill",
        objectKind: "reply",
        sourcePeerId: SOURCE_PEER_ID,
        source: source({ authorKind: "external" }),
      }),
    ).toEqual(DeliveryDecision.apply());
  });

  it("skips a missing source on insert and update", () => {
    expect(
      deliveryPolicy({
        op: "insert",
        objectKind: "post",
        sourcePeerId: SOURCE_PEER_ID,
        source: Option.none(),
      }),
    ).toEqual(DeliveryDecision.skip({ reason: "source_missing" }));
    expect(
      deliveryPolicy({
        op: "update",
        objectKind: "reply",
        sourcePeerId: SOURCE_PEER_ID,
        source: Option.none(),
      }),
    ).toEqual(DeliveryDecision.skip({ reason: "source_missing" }));
  });

  it("applies deletes without a source", () => {
    expect(
      deliveryPolicy({
        op: "delete",
        objectKind: "reply",
        sourcePeerId: SOURCE_PEER_ID,
        source: Option.none(),
      }),
    ).toEqual(DeliveryDecision.apply());
  });

  it("keeps internal replies, app-stream conversations and local authors local", () => {
    const decide = (row: Partial<PolicySource>) =>
      deliveryPolicy({
        op: "insert",
        objectKind: "reply",
        sourcePeerId: SOURCE_PEER_ID,
        source: source(row),
      });

    expect(decide({ internal: true })).toEqual(DeliveryDecision.skip({ reason: "internal" }));
    expect(decide({ rootAppStreamId: "stream-1" })).toEqual(
      DeliveryDecision.skip({ reason: "app_stream" }),
    );
    expect(decide({ authorKind: "app" })).toEqual(
      DeliveryDecision.skip({ reason: "local_author" }),
    );
    expect(decide({ authorKind: "imported" })).toEqual(
      DeliveryDecision.skip({ reason: "local_author" }),
    );
    expect(decide({ authorKind: "agent" })).toEqual(
      DeliveryDecision.skip({ reason: "local_author" }),
    );
    expect(decide({ rootAuthorKind: "imported" })).toEqual(
      DeliveryDecision.skip({ reason: "local_author" }),
    );
  });

  it("never re-sends a mirror row and accepts a registered origin row", () => {
    expect(
      deliveryPolicy({
        op: "update",
        objectKind: "post",
        sourcePeerId: SOURCE_PEER_ID,
        source: source({ registeredOriginPeerId: Option.some("peer-elsewhere") }),
      }),
    ).toEqual(DeliveryDecision.skip({ reason: "mirror_echo" }));
    expect(
      deliveryPolicy({
        op: "update",
        objectKind: "post",
        sourcePeerId: SOURCE_PEER_ID,
        source: source({ registeredOriginPeerId: Option.some(SOURCE_PEER_ID) }),
      }),
    ).toEqual(DeliveryDecision.apply());
  });

  it("relays another peer's mirror only while backfilling a different target", () => {
    const decide = ({ op, originPeerId, targetPeerId }: RelayCase) =>
      deliveryPolicy({
        op,
        objectKind: "post",
        sourcePeerId: SOURCE_PEER_ID,
        targetPeerId,
        source: source({
          authorKind: "external",
          rootAuthorKind: "external",
          registeredOriginPeerId: Option.some(originPeerId),
        }),
      });
    const echo = DeliveryDecision.skip({ reason: "mirror_echo" });

    expect(
      decide({ op: "backfill", originPeerId: "peer-slack", targetPeerId: "peer-joining" }),
    ).toEqual(DeliveryDecision.apply());
    expect(
      decide({ op: "backfill", originPeerId: "peer-joining", targetPeerId: "peer-joining" }),
    ).toEqual(echo);
    expect(decide({ op: "backfill", originPeerId: "peer-slack" })).toEqual(echo);
    expect(
      decide({ op: "insert", originPeerId: "peer-slack", targetPeerId: "peer-joining" }),
    ).toEqual(echo);
    expect(
      decide({ op: "update", originPeerId: "peer-slack", targetPeerId: "peer-joining" }),
    ).toEqual(echo);
  });

  it("does not deliver decisions yet", () => {
    expect(
      deliveryPolicy({
        op: "insert",
        objectKind: "decision",
        sourcePeerId: SOURCE_PEER_ID,
        source: source(),
      }),
    ).toEqual(DeliveryDecision.skip({ reason: "unsupported_kind" }));
  });
});
