import type { ConnectCard } from "./connectTypes";
import { ConnectInviteInfoSchema, ConnectViewGateSchema } from "@reintersect/effect/schema/connect";
import { Array, Option, Schema } from "effect";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import {
  CONNECT_FIXTURE_API_ORIGIN,
  CONNECT_FIXTURE_IDS,
  CONNECT_FIXTURE_LOGOS,
  circleWire,
  conversationWire,
  gateWire,
  openInviteWire,
} from "$lib/server/connectOgWireFixture";
import ConnectOgCard from "./ConnectOgCard.svelte";
import { connectGateCard, connectInviteCard } from "./connectCard";
import { connectStateCard } from "./connectStateCard";

const HOST_LOGO = "data:image/png;base64,iVBORw0KGgoAAAAhost";

const PHOTO = "data:image/jpeg;base64,/9j/";

const IMAGES = new Map([
  [CONNECT_FIXTURE_LOGOS.host, HOST_LOGO],
  [openInviteWire().invitedBy.avatarUrl, PHOTO],
]);

const NO_IMAGES = new Map<string, string>();

const gate = Schema.decodeUnknownSync(ConnectViewGateSchema)(gateWire());

const openInvite = Schema.decodeUnknownSync(ConnectInviteInfoSchema.members[0])(openInviteWire());

const facesOf = (card: ConnectCard) =>
  Array.filterMap(card.dots, ({ key, face, accent }) =>
    Option.map(Option.fromNullable(face), ({ kind, key: person }) => [key, person, kind, accent]),
  );

const cardHtml = (card: ConnectCard) => render(ConnectOgCard, { props: { card } }).body;

describe("connectGateCard", () => {
  it("shows the host, its provider and the sign-in line, and nothing the link shares", () => {
    const card = connectGateCard(gate, IMAGES);

    expect(card).toMatchObject({
      header: {
        tiles: [{ logo: HOST_LOGO, initial: "A", badge: "slack" }],
        label: "Acme",
      },
      title: "Sign in with Slack to view",
      body: null,
      facts: [],
    });
    expect(Object.keys(card).sort()).toEqual(["body", "dots", "facts", "header", "title"]);
    expect(facesOf(card)).toEqual([]);
  });

  it("names Discord for a Discord channel and marks an ended connection", () => {
    const card = connectGateCard({ ...gate, provider: "discord", state: "ended" }, NO_IMAGES);

    expect(card).toMatchObject({
      header: { tiles: [{ logo: null, badge: "discord" }] },
      title: "Sign in with Discord to view",
      facts: [{ text: "Archived", accent: false }],
    });
  });
});

describe("connectInviteCard", () => {
  it("puts the inviter's face in the heart of the mark under the host workspace", () => {
    const card = connectInviteCard(openInvite, IMAGES);

    expect(card).toMatchObject({
      header: { tiles: [{ key: "org_acme", logo: HOST_LOGO }], label: "Acme" },
      title: "🤝 Rocicorp",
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
    { name: "gate", card: connectGateCard(gate, IMAGES) },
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

  it("draws the provider badge and a workspace initial when there's no logo", () => {
    const html = cardHtml(connectGateCard(gate, NO_IMAGES));

    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toMatch(/>\s*A\s*</u);
  });

  it("never draws what the read-only link shares", () => {
    const html = cardHtml(connectGateCard(gate, IMAGES));
    const circle = circleWire();
    const conversation = conversationWire();

    expect(html).toContain("Sign in with Slack to view");
    expect(html).not.toContain(circle.circleName);
    expect(html).not.toContain(conversation.title);
    expect(html).not.toContain(conversation.author.name);
    expect(html).not.toContain("Two blockers left");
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
