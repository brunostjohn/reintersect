import type { Track } from "livekit-client";
import type { CallProfile } from "$lib/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import {
  externalWorkspaceOf,
  isPersonParticipant,
  type ParticipantLike,
  type PublicationLike,
  parseCallIdentity,
  perspectiveName,
  toParticipantView,
} from "./participantView";

const track = (sid: string) => ({ sid }) as unknown as Track;

const STAMP = 1_756_000_000_000;

const participant = (
  overrides: Partial<ParticipantLike> & { publications?: PublicationLike[] },
): ParticipantLike => ({
  identity: "member:m1",
  name: "",
  sid: "PA_1",
  isLocal: false,
  attributes: {},
  connectionQuality: "excellent",
  trackPublications: new Map(
    (overrides.publications ?? []).map((publication) => [publication.source, publication]),
  ),
  ...overrides,
});

const view = (value: ParticipantLike, profiles = new Map<string, CallProfile>()) =>
  toParticipantView({
    participant: value,
    localIdentity: "member:self",
    profiles,
    speakingIdentities: new Set(["member:m1"]),
  });

describe("parseCallIdentity", () => {
  it.each([
    ["member:abc", { kind: "member", id: "abc" }],
    ["guest:p1", { kind: "guest", id: "p1" }],
    ["agent:notes", { kind: "agent", id: "notes" }],
    ["external:actor-1", { kind: "external", id: "actor-1" }],
    ["member:with:colon", { kind: "member", id: "with:colon" }],
    ["stranger", { kind: "guest", id: "stranger" }],
  ])("parses %s", (identity, expected) => {
    expect(parseCallIdentity(identity)).toEqual(expected);
  });
});

describe("toParticipantView", () => {
  it("prefers the member profile name and image", () => {
    const profiles = new Map([
      ["m1", { name: "Ada Lovelace", image: "https://img/ada", imageTransformedAt: null }],
    ]);
    const result = view(participant({ name: "ada" }), profiles);

    expect(result).toMatchObject({
      name: "Ada Lovelace",
      image: "https://img/ada",
      imageTransformedAt: null,
      imageSrcset: undefined,
      kind: "member",
      memberId: "m1",
      isSpeaking: true,
      quality: "excellent",
    });
  });

  it("derives the avatar ladder once the member image is transformed", () => {
    const image = `${APOLLO_IMAGE_ORIGIN}/avatars/ada.png`;
    const profiles = new Map([["m1", { name: "Ada Lovelace", image, imageTransformedAt: STAMP }]]);
    const result = view(participant({}), profiles);

    expect(result.image).toBe(image);
    expect(result.imageTransformedAt).toBe(STAMP);
    expect(result.imageSrcset?.split(", ")).toStrictEqual([
      `${APOLLO_IMAGE_ORIGIN}/avatars/ada.png__v/w64.webp 64w`,
      `${APOLLO_IMAGE_ORIGIN}/avatars/ada.png__v/w128.webp 128w`,
      `${APOLLO_IMAGE_ORIGIN}/avatars/ada.png__v/w256.webp 256w`,
    ]);
  });

  it("leaves guests and imageless members without a ladder", () => {
    const profiles = new Map([["m1", { name: "Ada", image: null, imageTransformedAt: STAMP }]]);

    expect(view(participant({}), profiles).imageSrcset).toBeUndefined();
    expect(view(participant({ identity: "guest:g1" }), profiles)).toMatchObject({
      image: null,
      imageTransformedAt: null,
      imageSrcset: undefined,
    });
  });

  it("falls back from profile to participant name to Member", () => {
    expect(view(participant({ name: "Ada" })).name).toBe("Ada");
    expect(view(participant({ name: "  " })).name).toBe(m.calls_stage_member_fallback_name());
  });

  it("names guests from attributes, then participant name, then Guest", () => {
    const guest = { identity: "guest:g1" };

    expect(view(participant({ ...guest, attributes: { name: "Priya" }, name: "x" })).name).toBe(
      "Priya",
    );
    expect(view(participant({ ...guest, name: "Sam" })).name).toBe("Sam");
    expect(view(participant(guest)).name).toBe(m.calls_recap_guest_fallback_name());
    expect(view(participant(guest)).memberId).toBeNull();
  });

  it("names agents from attributes or Reintersect, never a hard-coded agent noun", () => {
    expect(view(participant({ identity: "agent:a", attributes: { name: "Notetaker" } })).name).toBe(
      "Notetaker",
    );
    expect(view(participant({ identity: "agent:a", name: "ignored" })).name).toBe("Reintersect");
  });

  it("reads tracks by source and treats muted publications as off", () => {
    const camera = track("TR_cam");
    const result = view(
      participant({
        publications: [
          { source: "camera", track: camera, isMuted: false },
          { source: "microphone", track: track("TR_mic"), isMuted: true },
          { source: "screen_share", track: track("TR_screen"), isMuted: false },
        ],
      }),
    );

    expect(result.cameraTrack).toBe(camera);
    expect(result.camEnabled).toBe(true);
    expect(result.micEnabled).toBe(false);
    expect(result.micTrack).not.toBeNull();
    expect(result.screenTrack).not.toBeNull();
  });

  it("marks the local participant and normalises unknown quality", () => {
    const result = view(participant({ identity: "member:self", connectionQuality: "unknown" }));

    expect(result.isLocal).toBe(true);
    expect(result.quality).toBe("good");
  });

  it("reads the away attribute as epoch milliseconds", () => {
    const away = (value: string | undefined) =>
      view(participant({ attributes: value === undefined ? {} : { away_until: value } }))
        .awayUntilMs;

    expect(away(String(STAMP))).toBe(STAMP);
    expect(away("")).toBeNull();
    expect(away(undefined)).toBeNull();
    expect(away("soon")).toBeNull();
    expect(away("-5")).toBeNull();
  });
});

describe("isPersonParticipant", () => {
  it("keeps standard participants and drops LiveKit agents", () => {
    expect(isPersonParticipant({})).toBe(true);
    expect(isPersonParticipant({ kind: 0 })).toBe(true);
    expect(isPersonParticipant({ kind: 4 })).toBe(false);
  });
});

describe("connected workspace names", () => {
  const dana = participant({
    identity: "external:actor-dana",
    name: "Dana Okafor · Rocicorp",
    attributes: { name: "Dana Okafor", workspace: "Rocicorp", kind: "external" },
  });

  it("labels someone from a connected workspace with their workspace at the host", () => {
    expect(view(dana)).toMatchObject({
      kind: "external",
      memberId: null,
      name: "Dana Okafor · Rocicorp",
    });
  });

  it("keeps the LiveKit name when the attributes are missing", () => {
    expect(
      view(participant({ identity: "external:actor-dana", name: "Dana Okafor · Rocicorp" })).name,
    ).toBe("Dana Okafor · Rocicorp");
  });

  it("names the host's members by workspace and colleagues plainly for a connected viewer", () => {
    const perspective = { memberWorkspace: "Northwind", homeWorkspace: "Rocicorp" };
    const roster = (value: ParticipantLike) =>
      toParticipantView({
        participant: value,
        localIdentity: "external:actor-dana",
        profiles: new Map(),
        speakingIdentities: new Set(),
        perspective,
      }).name;

    expect(roster(dana)).toBe("Dana Okafor");
    expect(roster(participant({ identity: "member:m1", name: "Grace Hopper" }))).toBe(
      "Grace Hopper · Northwind",
    );
    expect(roster(participant({ identity: "guest:p1", attributes: { name: "Priya" } }))).toBe(
      "Priya",
    );
  });

  it("reads the home workspace only from an external identity", () => {
    expect(externalWorkspaceOf(dana)).toBe("Rocicorp");
    expect(
      externalWorkspaceOf(participant({ identity: "member:m1", attributes: { workspace: "X" } })),
    ).toBeNull();
  });

  it("composes names only for kinds that carry a workspace", () => {
    const perspective = { memberWorkspace: null, homeWorkspace: null };

    expect(
      perspectiveName({ kind: "guest", name: "Priya", workspaceName: "Acme", perspective }),
    ).toBe("Priya");
    expect(
      perspectiveName({ kind: "external", name: "Dana", workspaceName: " ", perspective }),
    ).toBe("Dana");
  });
});
