import type { ConnectCard } from "./connectTypes";
import {
  ConnectInviteInfoSchema,
  ConnectViewAuthorSchema,
  ConnectViewCircleSchema,
  ConnectViewConversationSchema,
  ConnectViewReplyPageSchema,
  ConnectViewReplyRowSchema,
} from "@reintersect/effect/schema/connect";
import { Array, Option, Schema } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import {
  AARON_WIRE,
  CONNECT_FIXTURE_API_ORIGIN,
  CONNECT_FIXTURE_IDS,
  CONNECT_FIXTURE_LOGOS,
  circleWire,
  conversationWire,
  MARA_WIRE,
  openInviteWire,
  replyPageWire,
} from "$lib/server/connectOgWireFixture";
import ConnectOgCard from "./ConnectOgCard.svelte";
import {
  connectCircleCard,
  connectConversationCard,
  connectInviteCard,
  connectReplyCard,
} from "./connectCard";
import { connectStateCard } from "./connectStateCard";

const HOST_LOGO = "data:image/png;base64,iVBORw0KGgoAAAAhost";

const PEER_LOGO = "data:image/png;base64,iVBORw0KGgoAAAApeer";

const PHOTO = "data:image/jpeg;base64,/9j/";

const IMAGES = new Map([
  [CONNECT_FIXTURE_LOGOS.host, HOST_LOGO],
  [CONNECT_FIXTURE_LOGOS.peer, PEER_LOGO],
  [MARA_WIRE.avatarUrl, PHOTO],
  [openInviteWire().invitedBy.avatarUrl, PHOTO],
]);

const NO_IMAGES = new Map<string, string>();

const circle = Schema.decodeUnknownSync(ConnectViewCircleSchema)(circleWire());

const conversation = Schema.decodeUnknownSync(ConnectViewConversationSchema)(conversationWire());

const replyRow = (replyId: string) =>
  Option.getOrThrow(
    Array.findFirst(
      Schema.decodeUnknownSync(ConnectViewReplyPageSchema)(replyPageWire(replyId)).items,
      Schema.is(ConnectViewReplyRowSchema),
    ),
  );

const openInvite = Schema.decodeUnknownSync(ConnectInviteInfoSchema.members[0])(openInviteWire());

const aaron = Schema.decodeUnknownSync(ConnectViewAuthorSchema)(AARON_WIRE);

const facesOf = (card: ConnectCard) =>
  Array.filterMap(card.dots, ({ key, face, accent }) =>
    Option.map(Option.fromNullable(face), ({ kind, key: person }) => [key, person, kind, accent]),
  );

const cardHtml = (card: ConnectCard) => render(ConnectOgCard, { props: { card } }).body;

describe("connectCircleCard", () => {
  it("shows both workspaces, the circle and its most recent authors before its members", () => {
    const card = connectCircleCard(circle, IMAGES);

    expect(card).toMatchObject({
      header: {
        tiles: [
          { key: "org_acme", logo: HOST_LOGO, initial: "A", badge: null },
          { key: "peer_slack", logo: PEER_LOGO, initial: "R", badge: "slack" },
        ],
        label: null,
      },
      context: null,
      title: "🤝 Rocicorp",
      titleSize: "display",
      author: null,
      body: "Shared by Acme with Rocicorp",
      facts: [
        { text: "24 conversations", accent: false },
        { text: "5 decisions", accent: false },
      ],
    });
    expect(facesOf(card)).toEqual([
      ["top", "actor_lena", "facehash", false],
      ["centre", "actor_aaron", "facehash", true],
      ["inner-left", "actor_sam", "facehash", false],
      ["inner-right", "actor_mara", "photo", false],
      ["middle", "actor_dev", "facehash", false],
    ]);
  });

  it("marks an ended connection as an archive and skips counts of zero", () => {
    const ended = {
      ...circle,
      status: "disconnected" as const,
      conversationCount: 0,
      decisionCount: 0,
    };

    expect(connectCircleCard(ended, NO_IMAGES).facts).toEqual([
      { text: "Archived", accent: false },
    ]);
    expect(connectCircleCard({ ...circle, status: "revoked" }, NO_IMAGES).facts).toEqual([
      { text: "Archived", accent: false },
      { text: "24 conversations", accent: false },
    ]);
  });

  it("names the live peer over an ended one, and only the host without a peer", () => {
    const peer = {
      organizationId: null,
      kind: "slack" as const,
      status: "active" as const,
      avatarUrl: null,
    };
    const peers = [
      { ...peer, id: "peer_old", name: "Old Co", status: "disconnected" as const },
      { ...peer, id: "peer_new", name: "Northwind", kind: "reintersect" as const },
    ];

    expect(connectCircleCard({ ...circle, peers }, NO_IMAGES)).toMatchObject({
      header: { tiles: [{ key: "org_acme" }, { key: "peer_new", badge: null }] },
      body: "Shared by Acme with Northwind",
    });
    expect(connectCircleCard({ ...circle, peers: [] }, NO_IMAGES)).toMatchObject({
      header: { tiles: [{ key: "org_acme", logo: null }] },
      body: "Shared by Acme on Reintersect",
    });
  });
});

describe("connectConversationCard", () => {
  it("leads with the title, then the author, their workspace and the opening words", () => {
    const card = connectConversationCard({ circle, conversation }, IMAGES);

    expect(card).toMatchObject({
      header: { tiles: [{ key: "org_acme", logo: HOST_LOGO }], label: "🤝 Rocicorp" },
      title: "Importer rollout: what's left before Thursday?",
      titleSize: "headline",
      author: {
        name: "Mara Quinn",
        face: { kind: "photo", key: "actor_mara", src: PHOTO },
        chip: { label: "Acme", glyph: null },
      },
      body: "Thanks @Aaron for the replicator fix. Two blockers left: the billing migration and the pricing page copy. 🚀",
      facts: [
        { text: "8 replies", accent: false },
        { text: "Decided", accent: true },
      ],
    });
    expect(Array.map(facesOf(card), ([, person]) => person)).toEqual([
      "actor_mara",
      "actor_aaron",
      "actor_dev",
      "actor_sam",
    ]);
  });

  it("labels external and app authors the way the viewer does", () => {
    const external = connectConversationCard(
      { circle, conversation: { ...conversation, author: aaron } },
      NO_IMAGES,
    );
    const app = connectConversationCard(
      {
        circle,
        conversation: {
          ...conversation,
          author: { ...conversation.author, kind: "app", workspaceName: null },
        },
      },
      NO_IMAGES,
    );

    expect(external.author?.chip).toEqual({ label: "Rocicorp · Slack", glyph: "slack" });
    expect(external.author?.face).toMatchObject({ kind: "facehash", initials: "AB" });
    expect(app.author?.chip).toEqual({ label: "App", glyph: null });
  });

  it("leaves out the excerpt, the reply count and the decision when there are none", () => {
    const quiet = connectConversationCard(
      {
        circle,
        conversation: { ...conversation, content: { type: "doc" }, replyCount: 0, decision: null },
      },
      NO_IMAGES,
    );

    expect(quiet).toMatchObject({ body: null, facts: [] });
  });
});

describe("connectReplyCard", () => {
  it("quotes the reply, with the conversation as context and its author in the heart of the mark", () => {
    const card = connectReplyCard(
      { circle, conversation, reply: replyRow(CONNECT_FIXTURE_IDS.replyId) },
      IMAGES,
    );

    expect(card).toMatchObject({
      context: "Reply to “Importer rollout: what's left before Thursday?”",
      title: "“The billing migration is done on our side. Pricing copy lands tomorrow morning.”",
      titleSize: "quote",
      author: { name: "Aaron Boodman", chip: { label: "Rocicorp · Slack", glyph: "slack" } },
      body: null,
    });
    expect(facesOf(card)[0]).toEqual(["centre", "actor_aaron", "facehash", true]);
  });

  it("falls back to the conversation title for a reply without text", () => {
    const card = connectReplyCard(
      { circle, conversation, reply: replyRow(CONNECT_FIXTURE_IDS.quietReplyId) },
      NO_IMAGES,
    );

    expect(card).toMatchObject({
      context: null,
      title: "Importer rollout: what's left before Thursday?",
      titleSize: "headline",
      author: { name: "Aaron Boodman" },
    });
  });
});

describe("connectInviteCard", () => {
  it("puts the inviter's face in the heart of the mark under the host workspace", () => {
    const card = connectInviteCard(openInvite, IMAGES);

    expect(card).toMatchObject({
      header: { tiles: [{ key: "org_acme", logo: HOST_LOGO }], label: "Acme" },
      title: "🤝 Rocicorp",
      titleSize: "display",
      body: "Mara Quinn invited you to connect with this circle",
      facts: [{ text: "Works with Slack", accent: false }],
    });
    expect(facesOf(card)).toEqual([["centre", "actor_mara", "photo", true]]);
  });

  it("speaks for the workspace when the inviter is gone", () => {
    const card = connectInviteCard(
      { ...openInvite, invitedBy: null, paths: ["reintersect"] },
      NO_IMAGES,
    );

    expect(card).toMatchObject({ body: "Acme invited you to connect with this circle", facts: [] });
    expect(facesOf(card)).toEqual([]);
  });
});

describe("connect card markup", () => {
  it.each([
    { name: "circle", card: connectCircleCard(circle, IMAGES) },
    { name: "conversation", card: connectConversationCard({ circle, conversation }, IMAGES) },
    {
      name: "reply",
      card: connectReplyCard(
        { circle, conversation, reply: replyRow(CONNECT_FIXTURE_IDS.replyId) },
        IMAGES,
      ),
    },
    { name: "invite", card: connectInviteCard(openInvite, IMAGES) },
  ])("draws the $name card from data URIs only, never a link secret", ({ card }) => {
    const html = cardHtml(card);

    expect(html).toContain(card.title);
    expect(html).not.toContain(CONNECT_FIXTURE_IDS.key);
    expect(html).not.toContain(CONNECT_FIXTURE_IDS.connectionId);
    expect(html).not.toContain(CONNECT_FIXTURE_API_ORIGIN);
    expect(html).not.toContain("/connect/avatar/");
    expect(html).not.toContain(CONNECT_FIXTURE_LOGOS.peer);
  });

  it("draws a Slack peer's badge and a workspace initial when there's no logo", () => {
    const html = cardHtml(connectCircleCard(circle, NO_IMAGES));

    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toMatch(/>\s*A\s*</u);
    expect(html).toMatch(/>\s*R\s*</u);
  });
});

describe("connectStateCard", () => {
  it.each([
    ["linkInvalid", "This link doesn't work"],
    ["conversationMissing", "This conversation isn't shared here"],
    ["callMissing", "This call summary isn't shared here"],
    ["inviteExpired", "This invite has expired"],
    ["inviteConsumed", "This invite was already used"],
    ["inviteRevoked", "This invite was cancelled"],
    ["inviteUnknown", "This invite link doesn't work"],
  ] as const)("draws the %s state as a calm unavailable card", (state, title) => {
    expect(connectStateCard(state)).toMatchObject({
      id: "unavailable",
      title,
      detail: expect.any(String),
      writtenDots: 0,
    });
  });
});
