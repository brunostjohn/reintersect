import { describe, expect, it } from "@effect/vitest";
import { circleStoryGate, type StoryGate } from "@reintersect/effect/schema";
import { ANCHOR_ID_LENGTH, checkViewSafe, collectAnchors, project } from "@reintersect/story-doc";
import {
  gated,
  paragraph,
  privateSection,
  storyDoc,
  storyTestSchema,
  text,
} from "@reintersect/story-doc/testing";
import { Array, Either } from "effect";
import { signatureHash } from "#collab/room";
import { anchorIdFor } from "./anchorIds";

const schema = storyTestSchema();

const SALT = "anchor-salt";

const TEAM = circleStoryGate("team1");

const PUBLIC = { gates: new Set<StoryGate>(), sigHash: signatureHash({ salt: SALT, gates: [] }) };

const TEAM_SIG_HASH = signatureHash({ salt: SALT, gates: [TEAM] });

const ANCHOR_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

const publicIds = anchorIdFor({ salt: SALT, sigHash: PUBLIC.sigHash });

const coreWith = (secret: string) =>
  storyDoc(
    "Launch",
    paragraph("p1", text("Public plan")),
    privateSection({ blockId: "s1", gate: TEAM }, paragraph("p2", text(secret))),
    paragraph("p3", text("Ship "), gated("Friday", TEAM)),
  );

const publicProjection = (secret: string) =>
  Either.getOrThrow(project(coreWith(secret), { schema, signature: PUBLIC, anchorId: publicIds }));

describe("anchorIdFor", () => {
  it("returns the same id for the same salt, view and region", () => {
    const again = anchorIdFor({ salt: SALT, sigHash: PUBLIC.sigHash });

    expect(publicIds("b:s1")).toBe(again("b:s1"));
    expect(publicIds("i:p3:0")).toBe(again("i:p3:0"));
  });

  it("returns base64url ids of the anchor id length", () => {
    const ids = Array.map(["b:s1", "i:p3:0", "b@12", "i@40:2"], (regionKey) =>
      publicIds(regionKey),
    );

    for (const id of ids) {
      expect(id).toHaveLength(ANCHOR_ID_LENGTH);
      expect(id).toMatch(ANCHOR_ID_PATTERN);
    }
  });

  it("gives every view, region and story salt its own id", () => {
    const teamIds = anchorIdFor({ salt: SALT, sigHash: TEAM_SIG_HASH });
    const otherStory = anchorIdFor({ salt: "another-story-salt", sigHash: PUBLIC.sigHash });

    expect(publicIds("b:s1")).not.toBe(teamIds("b:s1"));
    expect(publicIds("b:s1")).not.toBe(publicIds("b:s2"));
    expect(publicIds("b:s1")).not.toBe(otherStory("b:s1"));
  });

  it("produces anchors the leak guard accepts", () => {
    const projection = publicProjection("Budget is tight");

    expect(Array.map(collectAnchors(projection.doc), ({ id }) => id)).toEqual([
      publicIds("b:s1"),
      publicIds("i:p3:0"),
    ]);
    expect(Either.isRight(checkViewSafe(projection.doc, { schema, signature: PUBLIC }))).toBe(true);
  });

  it("projects the same view when only hidden text changes", () => {
    const before = publicProjection("Budget is tight");
    const after = publicProjection("Budget is tight, so cut travel");

    expect(after.doc.eq(before.doc)).toBe(true);
    expect(after.anchors.get(publicIds("b:s1"))?.coreTo).toBeGreaterThan(
      before.anchors.get(publicIds("b:s1"))?.coreTo ?? 0,
    );
  });
});
