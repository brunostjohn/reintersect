import { describe, expect, it } from "@effect/vitest";
import { ReintersectAppManifestSchema } from "@reintersect/api/apps";
import { Option, Schema } from "effect";
import { staleAfterFrom } from "./clock";
import { blockDefinitionOf, manifestInputOf } from "./manifest";
import { computeTallies } from "./tallies";

const block = (overrides: Readonly<Record<string, unknown>> = {}) => ({
  type: "release-vote",
  title: "Release vote",
  insertable: true,
  reopenable: false,
  props: { type: "object" },
  state: { type: "object" },
  inputs: {
    verdict: { kind: "choice", values: ["go", "nogo"], anonymous: true },
    owner: { kind: "choice", values: ["me", "you"] },
  },
  sections: [],
  actions: [
    {
      name: "ship",
      description: "Ship the release to production.",
      hints: { readOnly: false, destructive: true, idempotent: false },
      scopes: [],
      agent: true,
    },
  ],
  ...overrides,
});

const storedManifest = (blocks: ReadonlyArray<unknown>) =>
  Schema.encodeSync(ReintersectAppManifestSchema)(
    Schema.decodeUnknownSync(ReintersectAppManifestSchema)({
      schemaVersion: 1,
      name: "Releases",
      slug: "releases",
      hosting: "reintersect",
      scopes: [],
      egressHosts: [],
      domains: [],
      env: [],
      blocks,
      references: [],
      messageActions: [],
      events: [],
    }),
  );

const NOW = new Date("2026-10-04T12:00:00.000Z");

const values = [
  { memberId: "ada", value: "go", updatedAt: 1 },
  { memberId: "grace", value: "nogo", updatedAt: 2 },
];

describe("block definitions from a synced manifest", () => {
  it("carries staleAfter from the wire manifest into the refresh deadline", () => {
    const stored = storedManifest([block({ staleAfter: 300 }), block({ type: "plain-vote" })]);

    const timed = Option.getOrThrow(blockDefinitionOf(stored, "release-vote"));
    const untimed = Option.getOrThrow(blockDefinitionOf(stored, "plain-vote"));

    expect(timed.staleAfter).toBe(300);
    expect(Option.getOrNull(staleAfterFrom(NOW, timed))).toEqual(
      new Date("2026-10-04T12:05:00.000Z"),
    );
    expect(untimed.staleAfter).toBeUndefined();
    expect(Option.isNone(staleAfterFrom(NOW, untimed))).toBe(true);
  });

  it("keeps anonymous inputs anonymous through tallies, by name or input handle", () => {
    const definition = Option.getOrThrow(
      blockDefinitionOf(storedManifest([block()]), "release-vote"),
    );
    const anonymousOf = (input: string) =>
      Option.exists(manifestInputOf(definition, input), ({ anonymous }) => anonymous === true);

    expect(anonymousOf("verdict")).toBe(true);
    expect(anonymousOf("i:verdict")).toBe(true);
    expect(anonymousOf("i:owner")).toBe(false);
    expect(computeTallies(values, anonymousOf("i:verdict"))).toEqual([
      { value: "go", count: 1, voters: [] },
      { value: "nogo", count: 1, voters: [] },
    ]);
    expect(computeTallies(values, anonymousOf("i:owner"))).toEqual([
      { value: "go", count: 1, voters: ["ada"] },
      { value: "nogo", count: 1, voters: ["grace"] },
    ]);
  });
});
