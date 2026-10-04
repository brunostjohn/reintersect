import { describe, expect, it } from "vitest";
import {
  CALL_SUMMARY_FIXTURE,
  STORY_VIEWER_MEMBER_ID,
} from "$lib/components/calls/block/callFixtures";
import {
  callMirrorFixture,
  MIRROR_PEOPLE,
  mirrorPersonFixture,
  mirrorStateFixtures,
} from "$lib/components/calls/block/mirrorFixtures";
import { recapFromMirror } from "./recapFromMirror";

const NOW = Date.UTC(2026, 8, 24, 15, 0);

const mirrors = mirrorStateFixtures(NOW);

describe("recapFromMirror", () => {
  it("renders a ready mirror from the host's side with people named by workspace", () => {
    const recap = recapFromMirror({
      mirror: mirrors.ended_summary,
      conversationTitle: "Pricing",
      memberId: undefined,
    });

    expect(recap).toMatchObject({
      title: "Pricing review with Rocicorp",
      subtitle: "Pricing",
      status: "ready",
      summary: CALL_SUMMARY_FIXTURE,
      viewerParticipantIds: [],
    });
    expect(recap.people.map(({ name, kind, handle }) => [name, kind, handle])).toEqual([
      ["Dana Okafor · Rocicorp", "member", "m1"],
      ["Kofi Mensah · Rocicorp", "member", "m2"],
      ["Ada Lovelace", "guest", "g1"],
      ["Priya Shah", "guest", "g2"],
    ]);
  });

  it("reads each person's side of the host's call from their room identity, not their handle", () => {
    const people = [
      mirrorPersonFixture({ name: "Dana Okafor", identity: "member:dana", handle: null }),
      mirrorPersonFixture({ name: "Ada Lovelace", identity: "external:actor-ada", handle: "m9" }),
      mirrorPersonFixture({ name: "Priya Shah", kind: "guest", identity: null, handle: null }),
    ];
    const recap = recapFromMirror({
      mirror: callMirrorFixture({ ...mirrors.ended_summary, people }),
      conversationTitle: "Pricing",
      memberId: undefined,
    });

    expect(recap.people.map(({ kind }) => kind)).toEqual(["member", "guest", "guest"]);
  });

  it("marks the viewer's own row so their next steps read as theirs", () => {
    const people = MIRROR_PEOPLE.map((person) =>
      person.kind === "local" ? { ...person, actorId: STORY_VIEWER_MEMBER_ID } : person,
    );
    const recap = recapFromMirror({
      mirror: callMirrorFixture({ ...mirrors.ended_summary, people }),
      conversationTitle: "Pricing",
      memberId: STORY_VIEWER_MEMBER_ID,
    });

    expect(recap.viewerParticipantIds).toEqual(["participant-ada"]);
  });

  it("follows the host's processing and a deleted recap", () => {
    expect(
      recapFromMirror({
        mirror: mirrors.ended_working,
        conversationTitle: "Pricing",
        memberId: undefined,
      }).status,
    ).toBe("summarizing");
    expect(
      recapFromMirror({
        mirror: mirrors.ended_recap_deleted,
        conversationTitle: "Pricing",
        memberId: undefined,
      }),
    ).toMatchObject({ status: "deleted", summary: null, degraded: false });
    expect(
      recapFromMirror({ mirror: mirrors.live, conversationTitle: "Pricing", memberId: undefined })
        .status,
    ).toBe("open");
  });
});
