import { describe, expect, it } from "@effect/vitest";
import { isTransactionOrigin, shouldSkipStoreHooks } from "@hocuspocus/server";
import { Option } from "effect";
import * as Y from "yjs";
import {
  connectionMemberOf,
  isClientOrigin,
  isLensOrigin,
  LENS_ORIGIN,
  LOAD_ORIGIN,
  MIRROR_ORIGIN,
} from "#collab/host/origins";

const CONNECTION_ORIGIN = { source: "connection", connection: {} };
const REDIS_ORIGIN = { source: "redis" };
const NOT_ORIGINS = [null, undefined, "lens", 1, {}, { source: "remote" }];

describe("collab transaction origins", () => {
  it("are local Hocuspocus origins that still reach the store hooks", () => {
    for (const origin of [LENS_ORIGIN, LOAD_ORIGIN, MIRROR_ORIGIN]) {
      expect(isTransactionOrigin(origin)).toBe(true);
      expect(shouldSkipStoreHooks(origin)).toBe(false);
    }
  });

  it("isLensOrigin matches only the lens origin itself", () => {
    expect(isLensOrigin(LENS_ORIGIN)).toBe(true);
    expect(isLensOrigin({ source: "local", context: { collab: "lens" } })).toBe(false);

    for (const origin of [LOAD_ORIGIN, MIRROR_ORIGIN, CONNECTION_ORIGIN, REDIS_ORIGIN]) {
      expect(isLensOrigin(origin)).toBe(false);
    }
    for (const origin of NOT_ORIGINS) expect(isLensOrigin(origin)).toBe(false);
  });

  it("isClientOrigin counts connection and Redis-relayed edits as client edits", () => {
    expect(isClientOrigin(CONNECTION_ORIGIN)).toBe(true);
    expect(isClientOrigin(REDIS_ORIGIN)).toBe(true);

    for (const origin of [LENS_ORIGIN, LOAD_ORIGIN, MIRROR_ORIGIN]) {
      expect(isClientOrigin(origin)).toBe(false);
    }
    for (const origin of NOT_ORIGINS) expect(isClientOrigin(origin)).toBe(false);
  });

  it("connectionMemberOf reads the member only from an authenticated client connection", () => {
    expect(
      connectionMemberOf({ source: "connection", connection: { context: { memberId: "alice" } } }),
    ).toEqual(Option.some("alice"));
    expect(connectionMemberOf({ source: "connection", connection: { context: {} } })).toEqual(
      Option.none(),
    );
    expect(
      connectionMemberOf({ source: "connection", connection: { context: { memberId: "" } } }),
    ).toEqual(Option.none());

    for (const origin of [LENS_ORIGIN, LOAD_ORIGIN, MIRROR_ORIGIN, REDIS_ORIGIN, ...NOT_ORIGINS]) {
      expect(connectionMemberOf(origin)).toEqual(Option.none());
    }

    expect(connectionMemberOf({ source: "local", context: { memberId: "alice" } })).toEqual(
      Option.none(),
    );
  });

  it("a nested transact without an origin reports the outer lens origin", () => {
    const doc = new Y.Doc();
    const origins: Array<unknown> = [];

    doc.on("update", (_update, origin) => origins.push(origin));
    doc.transact(() => {
      doc.transact(() => doc.getXmlFragment("story").insert(0, [new Y.XmlElement("paragraph")]));
    }, LENS_ORIGIN);

    expect(origins).toHaveLength(1);
    expect(isLensOrigin(origins[0])).toBe(true);
    expect(isClientOrigin(origins[0])).toBe(false);

    doc.destroy();
  });
});
