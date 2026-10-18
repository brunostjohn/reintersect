import type { CircleTopbarMember } from "./types";
import { describe, expect, it } from "vitest";
import { circleTopbarParticipants } from "./circleTopbarParticipants";

const LOCAL: CircleTopbarMember = { id: "local", memberId: "local", user: null };

const SELF: CircleTopbarMember = { id: "self", memberId: "self", user: null };

const EXTERNAL = Array.from(
  { length: 4 },
  (_, index): CircleTopbarMember => ({
    id: `external-${index}`,
    memberId: `external-${index}`,
    user: null,
    external: { displayName: `External ${index}`, avatarUrl: null },
  }),
);

describe("topbar participant faces", () => {
  it("includes both workspaces when the joined viewer is the only local participant", () => {
    const faces = circleTopbarParticipants({ local: [], self: SELF, external: EXTERNAL }).slice(
      0,
      3,
    );

    expect(faces.map(({ id }) => id)).toEqual(["external-0", "self", "external-1"]);
  });

  it("prefers other local members over the viewer and keeps an external face in the stack", () => {
    const faces = circleTopbarParticipants({ local: [LOCAL], self: SELF, external: EXTERNAL });

    expect(faces.slice(0, 3).map(({ id }) => id)).toEqual(["external-0", "local", "external-1"]);
    expect(faces.some(({ id }) => id === SELF.id)).toBe(false);
  });

  it("does not insert an unjoined viewer", () => {
    expect(circleTopbarParticipants({ local: [], self: undefined, external: EXTERNAL })).toEqual(
      EXTERNAL,
    );
  });
});
