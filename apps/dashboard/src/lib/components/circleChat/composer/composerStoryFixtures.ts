import type {
  MentionAdapter,
  MentionSuggestionItem,
  UploadProviderContext,
} from "@reintersect/tiptap-svelte";
import type { JSONContent } from "@tiptap/core";
import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import type { ChatFileUpload } from "./types";
import {
  documentNode,
  paragraphNode,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { ADA, KAI } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";

export type ComposerStoryScenario =
  | "empty"
  | "codeBlock"
  | "table"
  | "reply"
  | "replyAttachments"
  | "replyToggle"
  | "replyUnavailable"
  | "attachments"
  | "manyAttachments"
  | "uploadProgress"
  | "longPaste"
  | "pane"
  | "gif"
  | "slash"
  | "commands"
  | "sendFails"
  | "paneParity"
  | "paneDeferred";

export type ComposerStoryModel = "ready" | "none" | "stale";

export type ComposerStoryConnection = "none" | "slack";

export const STORY_AUTH = {
  memberId: "member-composer-story",
  orgId: "organization-story",
  userId: "user-composer-story",
};

export const STORY_CIRCLE_NAME = "Product";

export const STORY_PANE_TITLE = "Pricing page launch";

export const ADA_REPLY_TARGET: InlineReplyTarget = {
  kind: "message",
  messageId: "message-ada-pricing",
  streamEntryId: "01JCOMPOSERSTORYREPLY000001",
  author: ADA,
  snippet: "Can we hold the annual discount until the pricing page copy is final?",
  attachmentCount: 0,
};

export const REPLY_TARGETS: Partial<Record<ComposerStoryScenario, InlineReplyTarget>> = {
  reply: ADA_REPLY_TARGET,
  replyUnavailable: { kind: "unavailable", messageId: "message-deleted-launch" },
  replyAttachments: {
    kind: "message",
    messageId: "message-kai-screens",
    streamEntryId: "01JCOMPOSERSTORYREPLY000002",
    author: KAI,
    snippet: "",
    attachmentCount: 3,
  },
};

const codeBlockNode = (language: string, code: string): JSONContent => ({
  type: "codeBlock",
  attrs: { language },
  content: [textNode(code)],
});

const cell = (type: "tableHeader" | "tableCell", text: string): JSONContent => ({
  type,
  content: [text === "" ? paragraphNode() : textParagraphNode(text)],
});

const row = (type: "tableHeader" | "tableCell", texts: ReadonlyArray<string>): JSONContent => ({
  type: "tableRow",
  content: texts.map((text) => cell(type, text)),
});

export const STORY_DRAFTS: Partial<Record<ComposerStoryScenario, JSONContent>> = {
  codeBlock: documentNode([
    textParagraphNode("Here's the retry fix for the upload worker:"),
    codeBlockNode(
      "ts",
      'const upload = putObject(file).pipe(\n  Effect.retry(Schedule.exponential("1 second")),\n);',
    ),
  ]),
  table: documentNode([
    textParagraphNode("Where each plan lands after the change:"),
    {
      type: "table",
      content: [
        row("tableHeader", ["Plan", "Monthly", "Annual"]),
        row("tableCell", ["Team", "$12", "$120"]),
        row("tableCell", ["Business", "$24", ""]),
      ],
    },
  ]),
};

export const STORY_TYPED_TEXT = "Shipping the pricing page tomorrow, copy is locked";

const LONG_PASTE_LINES = [
  "Launch retro, raw notes",
  "- Pricing page went live at 09:40, two hours late because the annual toggle broke on Safari.",
  "- Support saw 14 tickets in the first hour, mostly about the old Team price still in emails.",
  "- Kai wants the checkout copy reviewed before we touch the discount again.",
  "- Ada is drafting the follow-up email for existing customers.",
];

export const STORY_LONG_PASTE = Array.from(
  { length: 320 },
  (_, index) => LONG_PASTE_LINES[index % LONG_PASTE_LINES.length],
).join("\n");

const scene = (hue: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="360" viewBox="0 0 480 360"><rect width="480" height="360" fill="hsl(${hue} 45% 78%)"/><circle cx="360" cy="96" r="44" fill="hsl(${hue + 30} 80% 88%)"/><path d="M0 260 L140 170 L250 240 L360 150 L480 230 L480 360 L0 360 Z" fill="hsl(${hue + 140} 30% 38%)"/></svg>`;

const imageFile = (name: string, hue: number) =>
  new File([scene(hue)], name, { type: "image/svg+xml" });

export const storyAttachmentFiles = () => [
  imageFile("launch-board.png", 210),
  imageFile("whiteboard-uploading.png", 32),
  new File(["pricing notes"], "pricing-notes.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }),
  new File(["budget"], "q3-budget-failed.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }),
  new File([], "standup-demo.mp4", { type: "video/mp4" }),
];

const MANY_ATTACHMENT_HUES = [210, 32, 128, 280, 350, 60, 180, 240, 15];

export const storyManyAttachmentFiles = () => [
  ...MANY_ATTACHMENT_HUES.map((hue, index) => imageFile(`launch-shot-${index + 1}.png`, hue)),
  new File(["pricing notes"], "pricing-notes.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  }),
  new File(["budget"], "q3-budget-failed.xlsx", {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  }),
];

export const storyUploadingFile = () =>
  new File([new Uint8Array(64 * 1024)], "launch-assets-uploading.zip", {
    type: "application/zip",
  });

export const STORY_UPLOAD_PROGRESS = 42;

const pending = <T>() => new Promise<T>(() => undefined);

export const storyFileUpload: ChatFileUpload = ({ file, onProgress }) => {
  if (file.name.includes("failed")) return Promise.reject(new Error("Story upload failed"));
  if (!file.name.includes("uploading")) return Promise.resolve({ id: `upload-${file.name}` });

  onProgress(STORY_UPLOAD_PROGRESS);

  return pending();
};

export const storyUploadProvider: UploadProviderContext = {
  uploadMutationOptions: {
    mutationKey: ["circleChatComposerStoryUpload"],
    mutationFn: ({ file }) => {
      if (file.name.includes("failed")) return Promise.reject(new Error("Story upload failed"));
      if (file.name.includes("uploading")) return pending();

      return Promise.resolve({ id: `upload-${file.name}` });
    },
  },
  videoUpload: {
    create: () => pending(),
    complete: () => pending(),
    onFailed: () => undefined,
  },
};

export const STORY_PANE_POST_ID = "post-composer-story-pricing";

const STORY_MODEL_PROVIDER = {
  id: "model-auth-composer-story",
  provider: "AnthropicClaudeCode",
  accountEmail: "sam@fieldwork.dev",
  createdAt: Date.parse("2026-10-06T09:00:00Z"),
  refreshFailedAt: null,
};

export const COMPOSER_STORY_MODEL_PROVIDERS: Record<ComposerStoryModel, ReadonlyArray<unknown>> = {
  ready: [STORY_MODEL_PROVIDER],
  none: [],
  stale: [{ ...STORY_MODEL_PROVIDER, refreshFailedAt: Date.parse("2026-10-09T09:00:00Z") }],
};

const SLACK_LINKED_AT = Date.parse("2026-10-01T09:00:00Z");

const storyConnectPeer = {
  statusReason: null,
  disconnectedAt: null,
  updatedAt: SLACK_LINKED_AT,
  avatarUrl: null,
};

const STORY_OWN_PEER = {
  ...storyConnectPeer,
  id: "composer-story-own-peer",
  kind: "reintersect",
  role: "host",
  status: "active",
  displayName: "Fieldwork",
  organizationId: STORY_AUTH.orgId,
};

const STORY_SLACK_PEER = {
  ...storyConnectPeer,
  id: "composer-story-slack-peer",
  kind: "slack",
  role: "peer",
  status: "active",
  displayName: "#launch",
  organizationId: null,
  chatChannelKind: null,
};

export const COMPOSER_STORY_CONNECTIONS: Record<ComposerStoryConnection, unknown> = {
  none: undefined,
  slack: { ...STORY_OWN_PEER, connection: { peers: [STORY_OWN_PEER, STORY_SLACK_PEER] } },
};

const STORY_MENTIONABLES: ReadonlyArray<MentionSuggestionItem> = [
  { id: "member-reina", type: "person", text: "Reina Ortiz", subtitle: "Design" },
  { id: "member-ada", type: "person", text: "Ada Lovelace", subtitle: "Engineering" },
  { id: "team-reinvention", type: "circle", text: "Reinvention", emoji: "🧪" },
  {
    id: "post-reinvoice",
    type: "post",
    text: "Reinvoice the annual plans",
    contextLabel: STORY_CIRCLE_NAME,
  },
];

export const storyMentionAdapter: MentionAdapter = {
  getDefaultItems: () => ({ items: [...STORY_MENTIONABLES], loading: false }),
  search: (query) =>
    Promise.resolve(
      STORY_MENTIONABLES.filter(({ text }) =>
        text.toLocaleLowerCase().startsWith(query.toLocaleLowerCase()),
      ),
    ),
};

export const draftStorageKey = (scope: "circleChat" | "circleChatPane", id: string) =>
  `drafts::${STORY_AUTH.orgId}::${STORY_AUTH.memberId}::${scope}::${id}`;
