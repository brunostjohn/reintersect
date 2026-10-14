// i18n-ignore-file: story fixture content standing in for links shared in a launch-week chat
import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { FixturePerson } from "$lib/story/chatPlayground/chatRowFixtures";
import type { LinkRowSource, LinkShareSource } from "./linksModel";
import { connectorResourceRefDetails } from "@reintersect/effect/schema";
import { Array, Order } from "effect";
import {
  STORY_ADA,
  STORY_JUN,
  STORY_KAI,
  STORY_MIRA,
  STORY_SAM,
  STORY_THEO,
} from "$lib/components/circleChat/board/boardStoryFixtures";
import { minutesAgo } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { actorIdOf, actorRow } from "$lib/story/chatPlayground/chatRowFixtures";

export interface StoryLinkRow extends LinkRowSource {
  readonly latestInCircle: boolean;
}

interface Conversation {
  readonly postId: string;
  readonly title: string;
  readonly titleSource?: "machine" | "person";
}

interface StoryLink {
  readonly provider: ConnectorResourceProviderValue;
  readonly externalRef: string;
  readonly url: string;
  readonly title: string;
  readonly siteName?: string;
}

interface StoryShareOptions {
  readonly id: string;
  readonly link: StoryLink;
  readonly person: FixturePerson;
  readonly minutes: number;
  readonly conversation?: Conversation;
  readonly why?: string;
}

const HOUR = 60;

const DAY = 24 * HOUR;

const PRICING: Conversation = {
  postId: "post-pricing",
  title: "Drop the annual toggle on pricing",
};
const SAML: Conversation = {
  postId: "post-saml",
  title: "SAML for the Hexclave pilot",
  titleSource: "person",
};
const DEMO: Conversation = { postId: "post-demo-video", title: "Demo video cut" };
const LAUNCH: Conversation = { postId: "post-launch-day", title: "Launch on Tuesday, not Monday" };

const web = (url: string, title: string, siteName?: string): StoryLink => ({
  provider: "Web",
  externalRef: `web:${url}`,
  url,
  title,
  siteName,
});

const PULL_REQUEST: StoryLink = {
  provider: "Github",
  externalRef: "github:pr:reintersect/reintersect#2109",
  url: "https://github.com/reintersect/reintersect/pull/2109",
  title: "Trial banner counts down from the workspace's own start date",
};
const ISSUE: StoryLink = {
  provider: "Linear",
  externalRef: "linear:issue:REI-412",
  url: "https://linear.app/reintersect/issue/REI-412",
  title: "REI-412 Remove the annual billing toggle",
};
const FIGMA = web(
  "https://www.figma.com/design/k3Yp2/Pricing-page?node-id=412-88",
  "Pricing page, v4",
  "Figma",
);
const YOUTUBE = web(
  "https://www.youtube.com/watch?v=launch-rough-cut",
  "Launch film, rough cut 3",
  "YouTube",
);
const X_POST = web(
  "https://x.com/reintersect/status/1844112233445566",
  "Thread draft: why we stopped asking people to write posts",
  "X",
);
const STRIPE = web(
  "https://docs.stripe.com/billing/subscriptions/trials",
  "Use trial periods on subscriptions",
  "Stripe Docs",
);
const OKTA = web(
  "https://developer.okta.com/docs/guides/build-sso-integration/saml2/main/",
  "Build a Single Sign-On integration with SAML",
  "Okta Developer",
);
const HOTEL = web("https://www.casadolisboa.example/rooms", "Casa do Lisboa, rooms and rates");

const storyShare = ({
  id,
  link,
  person,
  minutes,
  conversation,
  why,
}: StoryShareOptions): LinkRowSource => {
  const messageId = `message-${id}`;
  const createdAt = minutesAgo(minutes);
  const details = connectorResourceRefDetails(link);

  return {
    id: `share-${id}`,
    externalRef: link.externalRef,
    createdAt,
    replyId: messageId,
    postId: conversation?.postId ?? null,
    resource: {
      provider: link.provider,
      url: link.url,
      title: link.title,
      details:
        link.siteName === undefined || details._tag !== "web"
          ? details
          : { ...details, crawlStatus: "ready", siteName: link.siteName },
    },
    reply: {
      id: messageId,
      createdAt,
      authorId: actorIdOf(person),
      author: actorRow(person),
      referenceContexts: why === undefined ? [] : [{ externalRef: link.externalRef, line: why }],
    },
    post:
      conversation === undefined
        ? null
        : {
            id: conversation.postId,
            createdAt: minutesAgo(minutes + DAY),
            authorId: actorIdOf(person),
            author: actorRow(person),
            card: {
              titleText: conversation.title,
              titleSource: conversation.titleSource ?? "machine",
            },
            referenceContexts: [],
          },
  };
};

const STORY_SHARES: ReadonlyArray<LinkRowSource> = Array.sort(
  [
    storyShare({
      id: "pr-latest",
      link: PULL_REQUEST,
      person: STORY_THEO,
      minutes: 18,
      conversation: PRICING,
      why: "Ships the banner fix the pricing change depends on, so it has to land first.",
    }),
    storyShare({
      id: "figma",
      link: FIGMA,
      person: STORY_ADA,
      minutes: 35,
      conversation: PRICING,
      why: "The version without the annual toggle that everyone agreed on.",
    }),
    storyShare({
      id: "stripe-ada",
      link: STRIPE,
      person: STORY_ADA,
      minutes: 50,
      conversation: PRICING,
      why: "Trials can start without a card, which answers Kai's question about drop-off.",
    }),
    storyShare({ id: "hotel", link: HOTEL, person: STORY_THEO, minutes: 2 * HOUR }),
    storyShare({
      id: "issue-kai",
      link: ISSUE,
      person: STORY_KAI,
      minutes: 3 * HOUR,
      conversation: PRICING,
    }),
    storyShare({
      id: "okta",
      link: OKTA,
      person: STORY_MIRA,
      minutes: 4 * HOUR,
      conversation: SAML,
      why: "Hexclave's IT team asked for exactly this setup before the pilot can start.",
    }),
    storyShare({
      id: "youtube",
      link: YOUTUBE,
      person: STORY_SAM,
      minutes: 9 * HOUR,
      conversation: DEMO,
      why: "Cut 3 drops the onboarding section, which is the change Mira asked for.",
    }),
    storyShare({ id: "x-thread", link: X_POST, person: STORY_JUN, minutes: 26 * HOUR }),
    storyShare({
      id: "stripe-theo",
      link: STRIPE,
      person: STORY_THEO,
      minutes: 27 * HOUR,
      conversation: LAUNCH,
    }),
    storyShare({
      id: "issue-mira",
      link: ISSUE,
      person: STORY_MIRA,
      minutes: 30 * HOUR,
      conversation: PRICING,
      why: "Tracks the toggle removal so it doesn't slip past launch day.",
    }),
    storyShare({ id: "stripe-mira", link: STRIPE, person: STORY_MIRA, minutes: 4 * DAY }),
  ],
  Order.reverse(Order.mapInput(Order.number, ({ createdAt }: LinkRowSource) => createdAt)),
);

const sharedAs = ({ resource: _resource, ...share }: LinkRowSource): LinkShareSource => share;

const withSiblings = (rows: ReadonlyArray<LinkRowSource>) => {
  const byLink = Array.groupBy(rows, ({ externalRef }) => externalRef);

  return Array.map(
    rows,
    (row): StoryLinkRow => ({
      ...row,
      latestInCircle: byLink[row.externalRef]?.[0]?.id === row.id,
      resource:
        row.resource == null
          ? row.resource
          : { ...row.resource, occurrences: Array.map(byLink[row.externalRef] ?? [], sharedAs) },
    }),
  );
};

export const STORY_LINK_ROWS = withSiblings(STORY_SHARES);

export const storyManyLinks = (count: number) =>
  withSiblings(
    Array.makeBy(count, (index) =>
      storyShare({
        id: `archive-${index}`,
        link: web(
          `https://notes.example.com/standup/${index + 1}`,
          `Standup notes, week ${index + 1}`,
          "Team notes",
        ),
        person: [STORY_ADA, STORY_KAI, STORY_MIRA, STORY_THEO][index % 4] ?? STORY_ADA,
        minutes: 30 + index * 6 * HOUR,
        conversation: index % 3 === 0 ? undefined : SAML,
      }),
    ),
  );
