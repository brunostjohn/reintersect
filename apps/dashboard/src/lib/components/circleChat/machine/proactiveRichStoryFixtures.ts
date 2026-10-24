// i18n-ignore-file: story fixtures standing in for notes Reintersect writes on its own
import type { ReintersectReferenceDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { StoryZeroView } from "$lib/components/agents/storyZero";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type {
  HostedBlockSource,
  HostedIntegrationBlocks,
} from "$lib/components/editor/adapters/integrationBlockRows";
import { conversationPath } from "@reintersect/effect/schema";
import {
  documentNode,
  makeCallQuoteNode,
  makeIntegrationBlockNode,
  makeReferenceBlockNode,
  paragraphNode,
  personMentionNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { Array, Option, pipe, Schema } from "effect";
import { COMPLETE } from "$lib/components/agents/storyZero";
import { at, message, STORY_PEOPLE } from "$lib/components/circleChat/chat/chatStoryFixtures";
import { LABELS } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { memberIdOf } from "$lib/story/chatPlayground/chatRowFixtures";
import { citationView, MACHINE_STORY_TEAM } from "./machineStoryFixtures";
import { proactiveRow } from "./proactiveNoteFixtures";

const APP_ORIGIN = "https://app.reintersect.com";

const SSO_POST_ID = "post-hexclave-sso";

const SHARED_POST_ID = "post-billing-retries";

const REINTERSECT_APP = { name: "Reintersect", system: true, iconAssetId: null };

const BlockArgs = Schema.Struct({ blockId: Schema.String });

const fact = (label: string, value: string) => ({
  type: "uiFact",
  attrs: { label },
  content: [{ type: "text", text: value }],
});

const metric = (label: string, value: number, extra: object = {}) => ({
  type: "uiMetric",
  attrs: { label, value, ...extra },
});

const cell = (type: "tableHeader" | "tableCell", text: string): JSONContent => ({
  type,
  attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null },
  content: [textParagraphNode(text)],
});

const tableRow = (type: "tableHeader" | "tableCell", texts: ReadonlyArray<string>) => ({
  type: "tableRow",
  content: Array.map(texts, (text) => cell(type, text)),
});

interface StoryBlockOptions {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly content: ReadonlyArray<object>;
}

const hostedBlock = ({ id, summary, content }: StoryBlockOptions): HostedBlockSource => ({
  id,
  revision: 0,
  final: false,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary }, content },
  summary,
  reopenable: false,
  teamId: MACHINE_STORY_TEAM.id,
  createdByMemberId: null,
  staleAfter: null,
  updatedAt: at(5),
  app: REINTERSECT_APP,
  audienceSlots: [],
  viewerValues: [],
  tallies: [],
});

const blockNode = ({ id, title, summary }: StoryBlockOptions) =>
  makeIntegrationBlockNode({
    blockId: id,
    appId: "app-reintersect",
    blockType: "agent",
    title,
    summary,
  });

const TRIAGE_BLOCK: StoryBlockOptions = {
  id: "block-triage-checkout",
  title: "checkout-api errors",
  summary: "checkout-api has thrown 412 errors since the 14:02 deploy.",
  content: [
    {
      type: "uiFacts",
      content: [
        fact("Service", "checkout-api"),
        fact("First seen", "14:06"),
        fact("Errors", "412"),
        fact("Last deploy", "web 4211 at 14:02"),
      ],
    },
    {
      type: "uiChart",
      attrs: {
        kind: "line",
        title: "Errors per 10 minutes",
        series: [
          {
            name: "Errors",
            points: [
              { label: "13:40", value: 2 },
              { label: "13:50", value: 1 },
              { label: "14:00", value: 3 },
              { label: "14:10", value: 58 },
              { label: "14:20", value: 131 },
              { label: "14:30", value: 217 },
            ],
          },
        ],
      },
    },
  ],
};

const TRIAL_BLOCK: StoryBlockOptions = {
  id: "block-annual-trial",
  title: "Annual trial",
  summary: "48 trials, 13 converted, 27% conversion.",
  content: [
    {
      type: "uiMetrics",
      content: [
        metric("Trials", 48),
        metric("Converted", 13),
        metric("Conversion", 27, { unit: "%", delta: { value: 4, goodWhen: "up" } }),
      ],
    },
  ],
};

const STORY_BLOCKS = [TRIAGE_BLOCK, TRIAL_BLOCK];

const hosted = (block: StoryBlockOptions): HostedIntegrationBlocks => ({
  blocks: [hostedBlock(block)],
  mirrors: [],
});

export const STORY_SSO_CONVERSATION: ReintersectReferenceDetails = {
  provider: "reintersect",
  kind: "post",
  access: "full",
  identifier: SSO_POST_ID,
  url: `${APP_ORIGIN}/circles/${MACHINE_STORY_TEAM.slug}/conversation/${SSO_POST_ID}`,
  title: "Hexclave SSO setup",
  description: "Where Ada walked through the SAML certificate and how it rotates.",
  circleId: MACHINE_STORY_TEAM.id,
  circleName: "Launch",
  circleSlug: MACHINE_STORY_TEAM.slug,
  circleEmoji: null,
  authorMemberId: memberIdOf("ada"),
  authorName: "Ada Okafor",
  replyCount: 9,
  createdAt: new Date(at(60 * 24 * 30)).toISOString(),
  lastActivityAt: new Date(at(60 * 24 * 26)).toISOString(),
  decision: null,
};

export const resolveProactiveReference = () => Promise.resolve(STORY_SSO_CONVERSATION);

export const proactiveStoryView = (queryName: string | undefined, args: unknown): StoryZeroView =>
  queryName === "integrationBlocks.byId"
    ? {
        current: pipe(
          Schema.decodeUnknownOption(BlockArgs)(args),
          Option.flatMap(({ blockId }) =>
            Array.findFirst(STORY_BLOCKS, (block) => block.id === blockId),
          ),
          Option.map(hostedBlock),
          Option.getOrUndefined,
        ),
        details: COMPLETE,
      }
    : citationView(queryName, args);

export const WHO_KNOWS_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "theo-saml",
    author: STORY_PEOPLE.THEO,
    minutes: 21,
    conversation: LABELS.waiting,
    text: ["does anyone know how the Hexclave SAML certificate rotates?"],
  }),
  proactiveRow({
    id: "reintersect-who-knows",
    case: "who_knows",
    minutes: 20,
    conversation: LABELS.waiting,
    content: documentNode([
      paragraphNode([
        personMentionNode(memberIdOf("ada"), "Ada Okafor"),
        textNode(" set up Hexclave SSO last month and walked through the rotation here."),
      ]),
      makeReferenceBlockNode({
        provider: "reintersect",
        identifier: SSO_POST_ID,
        url: STORY_SSO_CONVERSATION.url,
        title: STORY_SSO_CONVERSATION.title,
      }),
    ]),
  }),
];

export const CALL_RECALL_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "kai-annual-page",
    author: STORY_PEOPLE.KAI,
    minutes: 19,
    conversation: LABELS.agreed,
    text: ["are we putting annual back on the pricing page this week?"],
  }),
  proactiveRow({
    id: "reintersect-call-recall",
    case: "call_recall",
    minutes: 18,
    conversation: LABELS.agreed,
    content: documentNode([
      textParagraphNode("Mira settled this on Tuesday's pricing call."),
      makeCallQuoteNode({
        source: {
          kind: "call",
          id: "call-pricing-review",
          postId: null,
          fromSeq: 41,
          toSeq: 42,
          startMs: 1_284_000,
          spokenAt: at(60 * 24 * 2),
        },
        turns: [
          {
            name: "Mira Santos",
            text: "Annual stays off the pricing page until the billing migration lands.",
          },
        ],
      }),
    ]),
  }),
];

export const FOLLOW_UP_ROWS: ReadonlyArray<ChatMessageRow> = [
  proactiveRow({
    id: "reintersect-follow-up",
    case: "follow_up",
    minutes: 16,
    conversation: LABELS.discussing,
    content: documentNode([
      paragraphNode([
        personMentionNode(memberIdOf("theo"), "Theo Lindqvist"),
        textNode(" said he'd send the "),
        textNode("SOC 2 bridge letter", [
          { type: "link", attrs: { href: "https://trust.example.com/bridge-letter" } },
        ]),
        textNode(" to Hexclave by "),
        textNode("Friday", [{ type: "bold" }]),
        textNode(". Two items from that call are still open."),
      ]),
      {
        type: "table",
        content: [
          tableRow("tableHeader", ["Item", "Owner", "Due"]),
          tableRow("tableCell", ["Bridge letter", "Theo", "Fri"]),
          tableRow("tableCell", ["Pen test summary", "Ada", "Mon"]),
        ],
      },
    ]),
  }),
];

export const TRIAGE_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "kai-checkout-500s",
    author: STORY_PEOPLE.KAI,
    minutes: 13,
    conversation: LABELS.discussing,
    text: ["checkout is throwing 500s again, anyone looking?"],
  }),
  proactiveRow({
    id: "reintersect-triage",
    case: "triage",
    minutes: 12,
    conversation: LABELS.discussing,
    content: documentNode([
      textParagraphNode(
        "Checkout errors started four minutes after the 14:02 deploy and they're still climbing.",
      ),
      blockNode(TRIAGE_BLOCK),
    ]),
    integrationBlocks: hosted(TRIAGE_BLOCK),
  }),
];

export const STATS_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "theo-trial",
    author: STORY_PEOPLE.THEO,
    minutes: 11,
    text: ["how did the annual trial do?"],
  }),
  proactiveRow({
    id: "reintersect-trial-stats",
    case: "answerable",
    minutes: 10,
    content: documentNode([
      textParagraphNode("The annual trial converted better than monthly did last quarter."),
      blockNode(TRIAL_BLOCK),
    ]),
    integrationBlocks: hosted(TRIAL_BLOCK),
  }),
];

export const OVERLAP_ROWS: ReadonlyArray<ChatMessageRow> = [
  message({
    id: "ada-retries",
    author: STORY_PEOPLE.ADA,
    minutes: 9,
    conversation: LABELS.waiting,
    text: ["failed renewals are retrying three times and charging twice"],
  }),
  proactiveRow({
    id: "reintersect-overlap-elsewhere",
    case: "overlap",
    minutes: 8,
    conversation: LABELS.waiting,
    text: "Started a shared conversation in Platform: Billing retries",
    related: {
      postId: SHARED_POST_ID,
      title: "Billing retries",
      circleName: "Platform",
      circleEmoji: null,
      href: conversationPath({ postId: SHARED_POST_ID, teamSlug: "platform" }),
    },
  }),
  message({
    id: "mira-dunning",
    author: STORY_PEOPLE.MIRA,
    minutes: 7,
    conversation: LABELS.agreed,
    text: ["dunning emails go out before the retry even runs"],
  }),
  proactiveRow({
    id: "reintersect-overlap-here",
    case: "overlap",
    minutes: 6,
    conversation: LABELS.agreed,
    text: "Started a shared conversation: Billing retries",
    related: {
      postId: SHARED_POST_ID,
      title: "Billing retries",
      circleName: "Launch",
      circleEmoji: null,
      href: conversationPath({ postId: SHARED_POST_ID, teamSlug: MACHINE_STORY_TEAM.slug }),
    },
  }),
];
