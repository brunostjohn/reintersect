import { pipe, Struct } from "effect";
import { describe, expect, it } from "vitest";
import { mirrorRsvpGroups } from "$lib/components/calls/block/callPeople";
import {
  callMirrorFixture,
  MIRROR_ORIGIN_PEER_ID,
  MIRROR_OWN_PEER_ID,
  MIRROR_PEOPLE,
  mirrorConnectionFixture,
  mirrorPersonFixture,
} from "$lib/components/calls/block/mirrorFixtures";
import {
  mirrorDetached,
  mirrorFacts,
  mirrorPeople,
  mirrorPersonName,
  mirrorSummary,
  toMirrorCallPerson,
  toMirrorDoorwayPerson,
  withoutDetachedMirrors,
} from "./callMirror";

const connection = (originStatus: string, readOnly = false) => ({
  readOnly,
  peers: [
    { id: MIRROR_ORIGIN_PEER_ID, status: originStatus },
    { id: MIRROR_OWN_PEER_ID, status: "active" },
  ],
});

describe("mirrorPeople", () => {
  it("decodes the snapshot people", () => {
    expect(mirrorPeople(callMirrorFixture()).map(({ name }) => name)).toEqual([
      "Dana Okafor",
      "Kofi Mensah",
      "Ada Lovelace",
      "Priya Shah",
    ]);
  });

  it("reads a malformed snapshot as nobody rather than throwing", () => {
    expect(mirrorPeople(callMirrorFixture({ people: [{ key: 1 }] }))).toEqual([]);
    expect(mirrorPeople(callMirrorFixture({ people: null }))).toEqual([]);
  });
});

describe("mirrorPersonName", () => {
  it("labels people from another workspace and keeps local people and guests plain", () => {
    expect(MIRROR_PEOPLE.map(mirrorPersonName)).toEqual([
      "Dana Okafor · Rocicorp",
      "Kofi Mensah · Rocicorp",
      "Ada Lovelace",
      "Priya Shah",
    ]);
  });

  it("falls back to a guest name when the snapshot has no name", () => {
    expect(mirrorPersonName(mirrorPersonFixture({ name: " ", kind: "guest" }))).toBe("Guest");
  });

  it("shows local people as members and others as who they are at the doorway", () => {
    expect(MIRROR_PEOPLE.map(toMirrorDoorwayPerson).map(({ kind, name }) => [kind, name])).toEqual([
      ["external", "Dana Okafor · Rocicorp"],
      ["external", "Kofi Mensah · Rocicorp"],
      ["member", "Ada Lovelace"],
      ["guest", "Priya Shah"],
    ]);
  });

  it("keys doorway faces by their room identity so they fly to their stage tiles", () => {
    expect(MIRROR_PEOPLE.map(toMirrorDoorwayPerson).map(({ identity }) => identity)).toEqual([
      "member:dana",
      "member:kofi",
      "external:actor-ada",
      "guest:priya",
    ]);
  });

  it("keys a face without a room identity by its participant", () => {
    const people = mirrorPeople(
      callMirrorFixture({ people: [mirrorPersonFixture({ name: "Dana Okafor", identity: null })] }),
    );

    expect(people.map(toMirrorDoorwayPerson).map(({ identity }) => identity)).toEqual([
      "participant-dana",
    ]);
  });

  it("reads a snapshot written without room identities as malformed", () => {
    const older = pipe(mirrorPersonFixture({ name: "Dana Okafor" }), Struct.omit("identity"));

    expect(mirrorPeople(callMirrorFixture({ people: [older] }))).toEqual([]);
  });

  it("shapes a person for the card faces without a member id", () => {
    expect(toMirrorCallPerson(mirrorPersonFixture({ name: "Dana Okafor" }))).toEqual({
      id: "participant-dana",
      memberId: null,
      name: "Dana Okafor · Rocicorp",
      image: null,
      imageTransformedAt: null,
    });
  });
});

describe("mirrorFacts and mirrorSummary", () => {
  it("counts the people who joined and decodes only a valid summary", () => {
    const ended = callMirrorFixture({ status: "ended", durationSeconds: 2280 });

    expect(mirrorFacts(ended)).toBe("38 min · 4 people");
    expect(mirrorSummary(callMirrorFixture({ summary: { headline: 1 } }))).toBeNull();
  });
});

describe("mirrorRsvpGroups", () => {
  it("groups invited people by answer and leaves uninvited people out", () => {
    const groups = mirrorRsvpGroups([
      mirrorPersonFixture({ name: "Dana Okafor", invited: true, rsvp: "going" }),
      mirrorPersonFixture({ name: "Kofi Mensah", invited: true, rsvp: null }),
      mirrorPersonFixture({ name: "Priya Shah", kind: "guest", invited: false }),
    ]);

    expect(groups.map(({ key, people }) => [key, people.map(({ name }) => name)])).toEqual([
      ["going", ["Dana Okafor · Rocicorp"]],
      ["pending", ["Kofi Mensah · Rocicorp"]],
    ]);
  });
});

describe("mirrorDetached", () => {
  it("stays attached while the host is active or paused", () => {
    expect(
      mirrorDetached({ originPeerId: MIRROR_ORIGIN_PEER_ID, connection: connection("active") }),
    ).toBe(false);
    expect(
      mirrorDetached({ originPeerId: MIRROR_ORIGIN_PEER_ID, connection: connection("paused") }),
    ).toBe(false);
  });

  it("detaches once the host left, the copy is read-only, or the circle has no connection", () => {
    expect(
      mirrorDetached({
        originPeerId: MIRROR_ORIGIN_PEER_ID,
        connection: connection("disconnected"),
      }),
    ).toBe(true);
    expect(
      mirrorDetached({
        originPeerId: MIRROR_ORIGIN_PEER_ID,
        connection: connection("active", true),
      }),
    ).toBe(true);
    expect(mirrorDetached({ originPeerId: MIRROR_ORIGIN_PEER_ID, connection: undefined })).toBe(
      true,
    );
  });
});

describe("withoutDetachedMirrors", () => {
  const shared = callMirrorFixture({ id: "mirror-shared", teamId: "team-shared" });
  const hostLeft = callMirrorFixture({ id: "mirror-host-left", teamId: "team-host-left" });
  const unknown = callMirrorFixture({ id: "mirror-unknown", teamId: "team-unknown" });

  it("keeps only mirrors whose circle is still connected to their host", () => {
    const kept = withoutDetachedMirrors(
      [shared, hostLeft, unknown],
      [
        { id: "team-shared", connectPeer: mirrorConnectionFixture("active") },
        { id: "team-host-left", connectPeer: mirrorConnectionFixture("disconnected") },
      ],
    );

    expect(kept.map(({ id }) => id)).toEqual(["mirror-shared"]);
  });

  it("drops every mirror until the circle's connection is known", () => {
    expect(withoutDetachedMirrors([shared], [{ id: "team-shared" }])).toEqual([]);
    expect(withoutDetachedMirrors([shared], [])).toEqual([]);
  });
});
