import { JoinInviteState } from "@reintersect/connect-svelte/join";
import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { SHARED_ROBOTS } from "$lib/constants";
import { joinPageMeta, joinTransitMeta } from "./meta";

const TOKEN = "invite_token-1";

const SHARE_ORIGIN = "https://shared.reintersect.test";

const PAGE_URL = `${SHARE_ORIGIN}/connect/join/${TOKEN}`;

const CARD_URL = `${PAGE_URL}/og.png`;

const PARTIES = {
  connectionId: "connection-1",
  hostOrganizationId: "org-1",
  hostWorkspaceName: "Northwind",
  hostWorkspaceLogoUrl: null,
  invitedBy: { id: "member-1", name: "Mara Quinn", avatarUrl: null },
};

const OPEN = JoinInviteState.Open({
  invite: {
    ...PARTIES,
    circleName: "Launch partners",
    circleEmoji: "🚀",
    paths: ["slack", "reintersect"],
  },
});

const metaFor = (state: JoinInviteState | undefined) =>
  joinPageMeta({ state, token: TOKEN, shareOrigin: SHARE_ORIGIN });

describe("joinPageMeta", () => {
  it("unfurls an open invite with the sentence, the circle's emoji and the invite card", () => {
    expect(metaFor(OPEN)).toMatchObject({
      title: m.connect_join_page_title({ workspace: "Northwind" }),
      description:
        "Mara Quinn from Northwind invited you to connect with their 🚀 Launch partners circle.",
      canonical: PAGE_URL,
      robots: SHARED_ROBOTS,
      openGraph: {
        url: PAGE_URL,
        title: "Invite from Northwind",
        images: [{ url: CARD_URL, alt: expect.stringContaining("🚀 Launch partners") }],
      },
      twitter: { cardType: "summary_large_image", image: CARD_URL },
    });
  });

  it("names only the workspace when nobody sent the invite", () => {
    const state = JoinInviteState.Open({
      invite: { ...OPEN.invite, invitedBy: null, circleEmoji: null },
    });

    expect(metaFor(state)).toMatchObject({
      description: "Northwind invited you to connect with their Launch partners circle.",
    });
  });

  it("unfurls a closed invite as its state card without naming anyone", () => {
    const meta = metaFor(JoinInviteState.Closed({ reason: "expired", parties: PARTIES }));

    expect(meta).toMatchObject({
      title: m.connect_join_state_page_title({ title: m.connect_join_invalid_expired_title() }),
      description: m.connect_og_invite_expired_detail(),
      openGraph: { title: m.connect_join_invalid_expired_title(), images: [{ url: CARD_URL }] },
    });
    expect(JSON.stringify(meta)).not.toContain("Mara");
    expect(JSON.stringify(meta)).not.toContain("Northwind");
  });

  it("unfurls an unknown token as the unknown-invite card", () => {
    expect(metaFor(JoinInviteState.Unknown())).toMatchObject({
      openGraph: { title: m.connect_join_invalid_unknown_title(), images: [{ url: CARD_URL }] },
    });
  });

  it.each([JoinInviteState.Unavailable({ reason: "upstream" }), undefined])(
    "gives a failed load only a title",
    (state) => {
      expect(metaFor(state)).toStrictEqual({
        title: m.connect_join_page_title_generic(),
        robots: SHARED_ROBOTS,
      });
    },
  );
});

describe("joinTransitMeta", () => {
  it("titles a page that has no card", () => {
    expect(joinTransitMeta(m.connect_join_slack_timed_out_title())).toStrictEqual({
      title: m.connect_join_state_page_title({ title: m.connect_join_slack_timed_out_title() }),
      robots: SHARED_ROBOTS,
    });
  });
});
