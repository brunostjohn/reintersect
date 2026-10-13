import { describe, expect, it } from "@effect/vitest";
import { Either } from "effect";
import { decodeProductionPayload } from "#evals/memory/production/payload";

const payloadObject = {
  mode: { personalExtraction: false, sourceKind: "coding_session" },
  currentDate: "2026-10-01",
  workspace: { name: "Acme", profile: null },
  people: [{ handle: "m1", name: "Ada Owner", isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [
    { handle: "r1", label: "acme/app", defaultBranch: "main", origin: "named", profile: null },
  ],
  existingMemories: [],
  priorMessages: [],
  newMessages: [
    {
      handle: "s1",
      from: "m1",
      role: "person",
      observedOn: "2026-10-01",
      context: false,
      evidenceFor: null,
      repositoryHandle: null,
      text: "Ship the release on Friday.",
      servingRequestOf: null,
    },
  ],
};

const decode = (payload: string, framingAt = 42) =>
  decodeProductionPayload({ payload: { framingAt, payload }, sourceKind: "coding_session" });

describe("decodeProductionPayload", () => {
  it("decodes the JSON that follows the framing sentence, leading newline included", () => {
    const decoded = decode(`\n${JSON.stringify(payloadObject)}`);

    expect(Either.isRight(decoded)).toBe(true);
    expect(Either.getOrThrow(decoded).newMessages).toHaveLength(1);
  });

  it("fails without reading the payload when the framing sentence was not found", () => {
    expect(decode(JSON.stringify(payloadObject), 0)).toStrictEqual(
      Either.left("framing sentence not found"),
    );
  });

  it("defaults members for payloads written before the member directory existed", () => {
    const { members: _members, ...withoutMembers } = payloadObject;
    const decoded = decode(JSON.stringify(withoutMembers));

    expect(Either.getOrThrow(decoded).members).toStrictEqual([]);
  });

  it("rejects an excess property and reports only the issue path, never the value", () => {
    const decoded = decode(JSON.stringify({ ...payloadObject, secretField: "do not echo me" }));

    expect(Either.isLeft(decoded)).toBe(true);
    expect(JSON.stringify(Either.getLeft(decoded))).not.toContain("do not echo me");
    expect(JSON.stringify(Either.getLeft(decoded))).toContain("secretField");
  });

  it("never echoes message text when the JSON itself is malformed", () => {
    const decoded = decode(`{"newMessages": "private words`);

    expect(Either.isLeft(decoded)).toBe(true);
    expect(JSON.stringify(Either.getLeft(decoded))).not.toContain("private words");
  });

  it("rejects a payload whose mode disagrees with the trace's source kind", () => {
    const decoded = decodeProductionPayload({
      payload: { framingAt: 42, payload: JSON.stringify(payloadObject) },
      sourceKind: "connector",
    });

    expect(Either.isLeft(decoded)).toBe(true);
  });
});
