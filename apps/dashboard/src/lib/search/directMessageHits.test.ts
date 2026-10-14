import type { Hit } from "meilisearch";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { toDirectMessage } from "./directMessageHits";
import { hitsToResults } from "./hitAdapters";

const VIEWER = "member-me";

const PARTNER = "member-alex";

const fromPartner: Hit = {
  id: "dm-1",
  authorMemberId: PARTNER,
  recipientMemberId: VIEWER,
  authorName: " Alex Morgan ",
  text: "Venue sent the contract back\nwith our changes",
  createdAt: 1_785_578_400,
  editedAt: null,
  _matchesPosition: { text: [{ start: 15, length: 8 }] },
  _rankingScore: 0.62,
};

const fromViewer: Hit = {
  ...fromPartner,
  id: "dm-2",
  authorMemberId: VIEWER,
  recipientMemberId: PARTNER,
  authorName: "Sam Rivera",
};

const federated = (hit: Hit): Hit => ({
  ...hit,
  _federation: { indexUid: "directMessages", queriesPosition: 0, weightedRankingScore: 0.5 },
});

describe("toDirectMessage", () => {
  it("names the author as the other person when they wrote the message", () => {
    expect(Option.getOrNull(toDirectMessage(fromPartner, VIEWER))).toEqual({
      key: "directMessage:dm-1",
      kind: "directMessage",
      id: "dm-1",
      title: "Venue sent the contract back with our changes",
      context: "Alex Morgan",
      partnerId: PARTNER,
      mine: false,
      createdAt: 1_785_578_400_000,
      meiliScore: 0.62,
      snippet: [
        { text: "Venue sent the ", highlighted: false },
        { text: "contract", highlighted: true },
        { text: " back\nwith our changes", highlighted: false },
      ],
    });
  });

  it("names the recipient as the other person when the viewer wrote the message", () => {
    const [result] = hitsToResults({ hits: [federated(fromViewer)], memberId: VIEWER });

    expect(result).toMatchObject({
      key: "directMessage:dm-2",
      partnerId: PARTNER,
      mine: true,
      meiliScore: 0.5,
    });
  });

  it("drops the hit when the viewer is unknown", () => {
    expect(hitsToResults({ hits: [federated(fromPartner)] })).toEqual([]);
  });

  it("drops a message the viewer is not part of", () => {
    expect(hitsToResults({ hits: [federated(fromPartner)], memberId: "member-other" })).toEqual([]);
  });

  it("drops a hit without both people", () => {
    expect(
      hitsToResults({
        hits: [federated({ id: "dm-3", authorMemberId: PARTNER, text: "hi", createdAt: 1 })],
        memberId: VIEWER,
      }),
    ).toEqual([]);
  });

  it("leaves the snippet out when nothing matched in the text", () => {
    const [result] = hitsToResults({
      hits: [federated({ ...fromPartner, _matchesPosition: undefined })],
      memberId: VIEWER,
    });

    expect(result?.snippet).toBeUndefined();
  });
});
