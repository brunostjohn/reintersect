import { describe, expect, it } from "@effect/vitest";
import { createHandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import { Either, Option, Schema } from "effect";

interface TestResolution {
  readonly kind: "member" | "source" | "decision";
  readonly persistentId: string;
}

const createRegistry = () =>
  createHandleRegistry<"member" | "source" | "decision", TestResolution>({
    member: { prefix: "m" },
    source: { prefix: "s" },
    decision: { prefix: "d", singleton: true },
  });

describe("handle registry", () => {
  it("exposes namespace schemas for decoding, encoding, and guards", () => {
    const registry = createRegistry();
    const memberSchema = registry.schema("member");
    const decisionSchema = registry.schema("decision");
    const handle = Schema.decodeUnknownSync(memberSchema)("m12");

    expect(Schema.encodeSync(memberSchema)(handle)).toBe("m12");
    expect(Schema.is(memberSchema)("m1")).toBe(true);
    expect(Schema.is(memberSchema)("m0")).toBe(false);
    expect(Schema.is(memberSchema)("m01")).toBe(false);
    expect(Schema.is(memberSchema)("member-a")).toBe(false);
    expect(Schema.is(decisionSchema)("d")).toBe(true);
    expect(Schema.is(decisionSchema)("d1")).toBe(false);
  });

  it("keeps identities distinct when kinds and ids contain separators", () => {
    const registry = createHandleRegistry<"a" | "a:b", TestResolution>({
      a: { prefix: "x" },
      "a:b": { prefix: "y" },
    });

    expect(
      registry.intern({
        kind: "a",
        identity: "b:c",
        value: { kind: "member", persistentId: "b:c" },
      }),
    ).toBe("x1");
    expect(
      registry.intern({
        kind: "a:b",
        identity: "c",
        value: { kind: "member", persistentId: "c" },
      }),
    ).toBe("y1");
  });

  it("returns the same handle for a repeated identity and distinct handles otherwise", () => {
    const registry = createRegistry();

    expect(
      registry.intern({
        kind: "member",
        identity: "member-a",
        value: { kind: "member", persistentId: "member-a" },
      }),
    ).toBe("m1");
    expect(
      registry.intern({
        kind: "member",
        identity: "member-a",
        value: { kind: "member", persistentId: "member-a" },
      }),
    ).toBe("m1");
    expect(
      registry.intern({
        kind: "member",
        identity: "member-b",
        value: { kind: "member", persistentId: "member-b" },
      }),
    ).toBe("m2");
  });

  it("numbers each namespace independently without prefix collisions", () => {
    const registry = createRegistry();

    expect(
      registry.intern({
        kind: "member",
        identity: "member-a",
        value: { kind: "member", persistentId: "member-a" },
      }),
    ).toBe("m1");
    expect(
      registry.intern({
        kind: "source",
        identity: "message-a",
        value: { kind: "source", persistentId: "message-a" },
      }),
    ).toBe("s1");
    expect(
      registry.intern({
        kind: "source",
        identity: "message-b",
        value: { kind: "source", persistentId: "message-b" },
      }),
    ).toBe("s2");
  });

  it("preserves insertion order in numbering, handles, and entries", () => {
    const registry = createRegistry();

    registry.intern({
      kind: "member",
      identity: "member-z",
      value: { kind: "member", persistentId: "member-z" },
    });
    registry.intern({
      kind: "member",
      identity: "member-a",
      value: { kind: "member", persistentId: "member-a" },
    });
    registry.intern({
      kind: "source",
      identity: "message-z",
      value: { kind: "source", persistentId: "message-z" },
    });

    expect(registry.handles("member")).toEqual(["m1", "m2"]);
    expect(registry.entries().map((entry) => [entry.handle, entry.identity])).toEqual([
      ["m1", "member-z"],
      ["m2", "member-a"],
      ["s1", "message-z"],
    ]);
  });

  it("allocates a singleton namespace once and rejects a second identity", () => {
    const registry = createRegistry();

    expect(
      registry.intern({
        kind: "decision",
        identity: "decision-a",
        value: { kind: "decision", persistentId: "decision-a" },
      }),
    ).toBe("d");
    expect(
      registry.intern({
        kind: "decision",
        identity: "decision-a",
        value: { kind: "decision", persistentId: "decision-a" },
      }),
    ).toBe("d");
    expect(() =>
      registry.intern({
        kind: "decision",
        identity: "decision-b",
        value: { kind: "decision", persistentId: "decision-b" },
      }),
    ).toThrow("singleton");
  });

  it("resolves only through the matching kind", () => {
    const registry = createRegistry();

    registry.intern({
      kind: "member",
      identity: "member-a",
      value: { kind: "member", persistentId: "member-a" },
    });

    expect(registry.resolve("member", "m1")).toEqual(
      Option.some({ kind: "member", persistentId: "member-a" }),
    );
    expect(registry.resolve("source", "m1")).toEqual(Option.none());
    expect(registry.resolve("member", "m2")).toEqual(Option.none());
    expect(registry.resolveAny("m1")).toEqual(
      Option.some({ kind: "member", value: { kind: "member", persistentId: "member-a" } }),
    );
    expect(registry.resolveAny("s9")).toEqual(Option.none());
  });

  it("looks up an allocated handle by identity", () => {
    const registry = createRegistry();

    registry.intern({
      kind: "member",
      identity: "member-a",
      value: { kind: "member", persistentId: "member-a" },
    });

    expect(registry.handleFor("member", "member-a")).toEqual(Option.some("m1"));
    expect(registry.handleFor("member", "member-b")).toEqual(Option.none());
    expect(registry.handleFor("source", "member-a")).toEqual(Option.none());
  });

  it("registers explicit handles and rejects duplicates and foreign namespaces", () => {
    const registry = createRegistry();

    const registered = registry.registerExplicit({
      kind: "source",
      handle: "s3",
      value: { kind: "source", persistentId: "message-c" },
    });
    const duplicate = registry.registerExplicit({
      kind: "source",
      handle: "s3",
      value: { kind: "source", persistentId: "message-d" },
    });
    const foreign = registry.registerExplicit({
      kind: "source",
      handle: "m1",
      value: { kind: "source", persistentId: "message-e" },
    });
    const malformed = registry.registerExplicit({
      kind: "source",
      handle: "s03",
      value: { kind: "source", persistentId: "message-f" },
    });

    expect(registered).toEqual(Either.right("s3"));
    expect(Either.getLeft(duplicate).pipe(Option.map((error) => error.reason))).toEqual(
      Option.some("duplicate_handle"),
    );
    expect(Either.getLeft(foreign).pipe(Option.map((error) => error.reason))).toEqual(
      Option.some("wrong_namespace"),
    );
    expect(Either.getLeft(malformed).pipe(Option.map((error) => error.reason))).toEqual(
      Option.some("wrong_namespace"),
    );
  });

  it("never re-allocates an explicitly registered handle", () => {
    const registry = createRegistry();

    registry.registerExplicit({
      kind: "source",
      handle: "s1",
      value: { kind: "source", persistentId: "message-a" },
    });

    expect(
      registry.intern({
        kind: "source",
        identity: "message-b",
        value: { kind: "source", persistentId: "message-b" },
      }),
    ).toBe("s2");
  });

  it("rejects mutation after sealing while lookups keep working", () => {
    const registry = createRegistry();

    registry.intern({
      kind: "member",
      identity: "member-a",
      value: { kind: "member", persistentId: "member-a" },
    });
    registry.seal();

    expect(() =>
      registry.intern({
        kind: "member",
        identity: "member-b",
        value: { kind: "member", persistentId: "member-b" },
      }),
    ).toThrow("sealed");
    expect(() =>
      registry.registerExplicit({
        kind: "source",
        handle: "s1",
        value: { kind: "source", persistentId: "message-a" },
      }),
    ).toThrow("sealed");
    expect(registry.handleFor("member", "member-a")).toEqual(Option.some("m1"));
  });

  it("rejects a spec with duplicate prefixes", () => {
    expect(() =>
      createHandleRegistry<"member" | "source", TestResolution>({
        member: { prefix: "m" },
        source: { prefix: "m" },
      }),
    ).toThrow("overlap");
  });

  it("rejects empty numbered and singleton prefixes during construction", () => {
    expect(() =>
      createHandleRegistry<"member", TestResolution>({
        member: { prefix: "" },
      }),
    ).toThrow('prefix for kind "member" must not be empty');

    expect(() =>
      createHandleRegistry<"decision", TestResolution>({
        decision: { prefix: "", singleton: true },
      }),
    ).toThrow('prefix for kind "decision" must not be empty');
  });

  it("rejects prefixes whose handle schemas overlap", () => {
    expect(() =>
      createHandleRegistry<"member" | "mention", TestResolution>({
        member: { prefix: "m" },
        mention: { prefix: "m1" },
      }),
    ).toThrow("overlap");

    expect(() =>
      createHandleRegistry<"member" | "decision", TestResolution>({
        member: { prefix: "m" },
        decision: { prefix: "m11", singleton: true },
      }),
    ).toThrow("overlap");
  });
});
