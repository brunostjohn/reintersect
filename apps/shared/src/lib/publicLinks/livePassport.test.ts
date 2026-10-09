import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { toScene } from "@reintersect/passport-svelte";
import { Array, Option } from "effect";
import { livePassportLink } from "./livePassport";
import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";

const { passport } = PUBLIC_LINK_STORY_FIXTURES;

const frozen = passport.payload.passport;

const AVATAR_URL = "https://apollo.example.com/member/avatar.jpg";

const LOGO_URL = "https://apollo.example.com/org/logo.png";

const LIVE_AVATAR = { image: AVATAR_URL, imageTransformedAt: null };

const renamed = {
  ...passport,
  sharer: { ...passport.sharer, name: "Ada Lovelace", avatarUrl: AVATAR_URL },
  workspace: { ...passport.workspace, name: "Analytical Engines", logoUrl: LOGO_URL },
};

const selfOf = (nodes: typeof frozen.nodes) =>
  Array.findFirst(nodes, ({ band }) => band === "self");

describe("livePassportLink", () => {
  it("draws the bearer as they are now, not as the snapshot froze them", () => {
    expect(livePassportLink(renamed).payload.passport.bearer).toEqual({
      ...frozen.bearer,
      memberId: passport.sharer.id,
      name: "Ada Lovelace",
      firstName: "Ada",
      avatar: LIVE_AVATAR,
      workspace: {
        name: "Analytical Engines",
        logo: { image: LOGO_URL, imageTransformedAt: null },
      },
    });
  });

  it("speaks in the renamed bearer's voice", () => {
    const scene = toScene(livePassportLink(renamed).payload.passport);

    expect(scene.bearer.firstName).toBe("Ada");
    expect(m.passport_public_timelapse_title({ name: scene.bearer.firstName })).toBe(
      "From Ada's first day",
    );
  });

  it("puts the live name and photo on the self node and leaves every other node frozen", () => {
    const { nodes } = livePassportLink(renamed).payload.passport;

    expect(selfOf(nodes)).toEqual(
      Option.map(selfOf(frozen.nodes), (self) => ({
        ...self,
        name: "Ada Lovelace",
        avatar: LIVE_AVATAR,
      })),
    );
    expect(Array.filter(nodes, ({ band }) => band !== "self")).toEqual(
      Array.filter(frozen.nodes, ({ band }) => band !== "self"),
    );
    expect(toScene(livePassportLink(renamed).payload.passport).names).toContain("Ada Lovelace");
  });

  it("titles the link by the bearer's live name", () => {
    expect(livePassportLink(renamed).link).toEqual({ ...passport.link, title: "Ada Lovelace" });
  });

  it("takes the bearer's id from the sharer, not the snapshot", () => {
    const scrubbed = {
      ...passport,
      payload: {
        ...passport.payload,
        passport: { ...frozen, bearer: { ...frozen.bearer, memberId: "" } },
      },
    };

    expect(livePassportLink(scrubbed).payload.passport.bearer.memberId).toBe(passport.sharer.id);
  });

  it("drops a photo the bearer has since removed and keeps the rest of the snapshot", () => {
    const photo = { image: AVATAR_URL, imageTransformedAt: 1 };
    const photographed = {
      ...passport,
      payload: {
        ...passport.payload,
        passport: {
          ...frozen,
          bearer: { ...frozen.bearer, avatar: photo },
          nodes: Array.map(frozen.nodes, (node) =>
            node.band === "self" ? { ...node, avatar: photo } : node,
          ),
        },
      },
    };
    const live = livePassportLink(photographed).payload.passport;

    expect(live.bearer.avatar).toBeNull();
    expect(Option.map(selfOf(live.nodes), ({ avatar }) => avatar)).toEqual(Option.some(null));
    expect(live.territories).toBe(frozen.territories);
    expect(live.edges).toBe(frozen.edges);
    expect(live.chapters).toBe(frozen.chapters);
  });
});
