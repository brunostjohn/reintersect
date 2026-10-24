import type { ChatRow } from "$lib/components/circleChat/types";
import {
  bulletListNode,
  documentNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import {
  TRAY_DOC,
  TRAY_FILES,
  TRAY_OVERFLOW,
  TRAY_PAIR,
  TRAY_SINGLE_LANDSCAPE,
  TRAY_VIDEO,
} from "$lib/components/circleChat/tray/trayStoryFixtures";
import { ATTACHMENTS_IN_CONTEXT_SCENARIO } from "./attachmentScenarioFixtures";
import {
  callRow,
  gifDoc,
  KAI_ASKS,
  message,
  reaction,
  replyTarget,
  STORY_ANCHOR,
  STORY_LABELS,
  STORY_PEOPLE,
} from "./chatStoryFixtures";
import { HINTS_SCENARIO, HINTS_UNANSWERED_SCENARIO } from "./hintScenarioFixtures";
import { NOT_ENGAGED_SCENARIO } from "./notEngagedScenarioFixtures";

const { ADA, KAI, MIRA, THEO } = STORY_PEOPLE;
const { PRICING, TYPING, SAML, VENDOR } = STORY_LABELS;

export interface ChatScenario {
  readonly rows: ReadonlyArray<ChatRow>;
  readonly starts: ReadonlyArray<string>;
  readonly unreadKey?: string;
}

const MIRA_SLEEP = message({
  id: "mira-sleep",
  author: MIRA,
  minutes: 44,
  conversation: TYPING,
  text: ["only happens after my laptop sleeps, then it's stuck on 'Ada is typing' forever"],
});

const ADA_PRICING = message({
  id: "ada-pricing",
  author: ADA,
  minutes: 40,
  conversation: PRICING,
  text: ["ok fine, kill the toggle. annual only comes up on sales calls anyway"],
  reactions: [reaction({ emoji: "👍", by: [KAI, THEO] }), reaction({ emoji: "🙏", by: [MIRA] })],
});

export const CONVERSATION_SCENARIO: ChatScenario = {
  starts: ["mira-sleep", "ada-pricing", "mira-saml"],
  rows: [
    MIRA_SLEEP,
    message({
      id: "mira-repro",
      author: MIRA,
      minutes: 43,
      conversation: TYPING,
      text: ["repro steps are in the doc, it's 100% with the lid closed for a minute"],
    }),
    KAI_ASKS,
    ADA_PRICING,
    message({
      id: "theo-reply",
      author: THEO,
      minutes: 38,
      conversation: TYPING,
      replyTo: replyTarget(KAI_ASKS),
      text: ["yes, to 'Reintersect team'. was that bad?"],
    }),
    message({
      id: "theo-follow",
      author: THEO,
      minutes: 37,
      conversation: TYPING,
      editedMinutes: 36,
      text: ["I can roll it back tonight if it's the culprit"],
    }),
    message({
      id: "kai-pricing",
      author: KAI,
      minutes: 35,
      conversation: PRICING,
      text: ["+1, and put the launch discount on the page, people screenshot it"],
    }),
    message({
      id: "mira-saml",
      author: MIRA,
      minutes: 20,
      conversation: SAML,
      text: ["moving this to review, PR is up for the SAML callback"],
    }),
  ],
};

export const UNFILED_SCENARIO: ChatScenario = {
  starts: [],
  rows: [
    message({ id: "ada-morning", author: ADA, minutes: 70, text: ["morning all ☕"] }),
    message({ id: "theo-morning", author: THEO, minutes: 69, text: ["morning! launch week 🚀"] }),
    message({
      id: "kai-lunch",
      author: KAI,
      minutes: 30,
      text: ["lunch? thinking the ramen place"],
      reactions: [reaction({ emoji: "🍜", by: [MIRA, THEO, ADA] })],
    }),
    message({
      id: "mira-pending",
      author: MIRA,
      minutes: 1,
      filing: { kind: "pending" },
      text: ["did anyone check whether the status page renewal went through?"],
    }),
  ],
};

export const ATTACHMENT_SCENARIO: ChatScenario = {
  starts: ["mira-photo"],
  rows: [
    message({
      id: "mira-photo",
      author: MIRA,
      minutes: 50,
      conversation: PRICING,
      text: ["new hero on staging"],
      attachments: TRAY_SINGLE_LANDSCAPE,
    }),
    message({
      id: "mira-pair",
      author: MIRA,
      minutes: 49,
      conversation: PRICING,
      attachments: TRAY_PAIR,
    }),
    message({
      id: "kai-album",
      author: KAI,
      minutes: 40,
      text: ["offsite photos"],
      attachments: TRAY_OVERFLOW,
    }),
    message({
      id: "ada-video",
      author: ADA,
      minutes: 30,
      conversation: PRICING,
      attachments: TRAY_VIDEO,
    }),
    message({
      id: "theo-doc",
      author: THEO,
      minutes: 20,
      conversation: PRICING,
      text: ["maker comment draft, read when you can"],
      attachments: TRAY_DOC,
    }),
    message({
      id: "ada-files",
      author: ADA,
      minutes: 10,
      conversation: PRICING,
      attachments: TRAY_FILES,
    }),
    message({
      id: "kai-gif",
      author: KAI,
      minutes: 5,
      isGif: true,
      content: gifDoc("https://picsum.photos/seed/party-gif/480/270"),
    }),
  ],
};

export const RECORDS_SCENARIO: ChatScenario = {
  starts: [],
  rows: [
    STORY_ANCHOR,
    callRow({
      status: "ended",
      title: "Launch go/no-go",
      minutes: 300,
      headline: "Go for Tuesday; the demo cut ships at 1:25",
    }),
    callRow({ status: "live", title: "Pricing page review", minutes: 12 }),
    callRow({ status: "scheduled", title: null, minutes: 8 }),
    callRow({ status: "cancelled", title: "Investor update dry run", minutes: 4 }),
  ],
};

const TANGLE_PLUS_ONE = message({
  id: "tangle-theo-plus",
  author: THEO,
  minutes: 46,
  conversation: PRICING,
  text: ["+1 on killing it. annual only ever comes up on sales calls"],
});

export const TANGLE_SCENARIO: ChatScenario = {
  starts: ["tangle-mira-stuck", "tangle-ada-toggle", "tangle-mira-saml", "tangle-kai-vendor"],
  rows: [
    message({
      id: "tangle-mira-stuck",
      author: MIRA,
      minutes: 51,
      conversation: TYPING,
      text: [
        "typing indicator is stuck again. 'Ada is typing…' for ten minutes and Ada was literally in a meeting",
      ],
    }),
    message({
      id: "tangle-mira-sleep",
      author: MIRA,
      minutes: 50,
      conversation: TYPING,
      text: ["only after my laptop wakes from sleep fwiw"],
    }),
    message({
      id: "tangle-ada-toggle",
      author: ADA,
      minutes: 48,
      conversation: PRICING,
      text: [
        "pricing page: can we kill the annual toggle? nobody clicks it and it makes the table twice as tall",
      ],
    }),
    message({
      id: "tangle-mira-socket",
      author: MIRA,
      minutes: 47,
      conversation: TYPING,
      text: ["@Kai can you check if the socket reconnect drops the typing events?"],
    }),
    TANGLE_PLUS_ONE,
    message({
      id: "tangle-kai-looking",
      author: KAI,
      minutes: 44,
      conversation: TYPING,
      text: ["looking. pretty sure we never resubscribe the presence channel after a reconnect"],
    }),
    message({
      id: "tangle-kai-toggle",
      author: KAI,
      minutes: 43,
      conversation: PRICING,
      text: ["and +1 on the toggle, I never see it in recordings"],
    }),
    message({
      id: "tangle-ada-fine",
      author: ADA,
      minutes: 42,
      conversation: PRICING,
      replyTo: replyTarget(TANGLE_PLUS_ONE),
      text: ["ok fine, kill the toggle. annual stays a sales call thing"],
      reactions: [reaction({ emoji: "👍", by: [KAI, THEO] })],
    }),
    message({
      id: "tangle-theo-duck",
      author: THEO,
      minutes: 41,
      text: ["who put a 🦆 in the standup notes"],
    }),
    message({
      id: "tangle-mira-saml",
      author: MIRA,
      minutes: 30,
      conversation: SAML,
      text: ["moving this to review, PR is up for the SAML callback"],
    }),
    message({
      id: "tangle-kai-fixed",
      author: KAI,
      minutes: 28,
      conversation: TYPING,
      text: ["fixed locally, the presence channel resubscribes now. PR in ten"],
    }),
    message({
      id: "tangle-kai-vendor",
      author: KAI,
      minutes: 27,
      conversation: VENDOR,
      text: ["also, the status page renewal is due friday. are we staying with the same vendor?"],
    }),
  ],
};

export const ARRIVING_KEYS: ReadonlyArray<string> = [
  "tangle-mira-saml",
  "tangle-kai-fixed",
  "tangle-kai-vendor",
];

export const UNREAD_SCENARIO: ChatScenario = {
  ...CONVERSATION_SCENARIO,
  unreadKey: "kai-pricing",
};

const AGENT_SCENARIO: ChatScenario = {
  starts: [],
  rows: [
    message({
      id: "agent-header",
      author: {
        actorId: "agent-reviewer",
        name: "Reintersect product review assistant",
        shortName: "Reintersect",
        isViewer: false,
        identity: {
          kind: "agent",
          id: "agent-reviewer",
          name: "Reintersect product review assistant",
          subtitle: null,
          avatarId: "agent-reviewer",
          href: undefined,
        },
      },
      minutes: 2,
      text: ["The staging checks are ready to review."],
    }),
  ],
};

const LIST_SCENARIO: ChatScenario = {
  starts: [],
  rows: [
    message({
      id: "list-alignment",
      author: ADA,
      minutes: 2,
      content: documentNode([
        textParagraphNode("A few things to check before we ship:"),
        bulletListNode([
          [textNode("Keep the bullets inside the message column.")],
          [
            textNode(
              "This longer item wraps onto another line on a phone, keeping its continuation aligned with the item text.",
            ),
          ],
        ]),
        {
          type: "orderedList",
          attrs: { start: 10 },
          content: [
            {
              type: "listItem",
              content: [
                textParagraphNode("Check numbered and nested lists too."),
                bulletListNode([[textNode("Nested bullets keep their own indentation.")]]),
              ],
            },
          ],
        },
        textParagraphNode("The next paragraph returns to the message edge."),
      ]),
    }),
  ],
};

const EDITED_LIST_SCENARIO: ChatScenario = {
  starts: [],
  rows: ["bulletList", "orderedList"].map((type) =>
    message({
      id: `edited-${type}`,
      author: THEO,
      minutes: 2,
      editedMinutes: 1,
      content: documentNode([
        textParagraphNode("Edited lists keep their indentation."),
        {
          ...bulletListNode([
            [textNode("First item")],
            [textNode("A longer second item that wraps on a phone and stays aligned.")],
          ]),
          type,
        },
      ]),
    }),
  ),
};

export const CHAT_SCENARIOS = {
  lists: LIST_SCENARIO,
  editedLists: EDITED_LIST_SCENARIO,
  agent: AGENT_SCENARIO,
  conversation: CONVERSATION_SCENARIO,
  unfiled: UNFILED_SCENARIO,
  attachments: ATTACHMENT_SCENARIO,
  attachmentsInContext: ATTACHMENTS_IN_CONTEXT_SCENARIO,
  records: RECORDS_SCENARIO,
  unread: UNREAD_SCENARIO,
  tangle: TANGLE_SCENARIO,
  hints: HINTS_SCENARIO,
  hintsUnanswered: HINTS_UNANSWERED_SCENARIO,
  notEngaged: NOT_ENGAGED_SCENARIO,
} as const;

export type ChatScenarioName = keyof typeof CHAT_SCENARIOS;
