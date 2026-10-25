import type { ConnectChatProvider } from "@reintersect/effect/schema";
import type { ViewerDocumentScope } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  documentNode,
  MentionIdSchema,
  makeMentionNode,
  paragraphNode,
  textNode,
  voiceMemoNode,
} from "@reintersect/tiptap/isomorphic";
import {
  EMPTY_DISCORD_RESOURCES,
  EMPTY_SLACK_RESOURCES,
  sanitizeViewerDocument,
  tiptapToDiscord,
  tiptapToSlack,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, HashSet, Layer, Record } from "effect";
import { withConversationLinks, withMomentLinks } from "#connect/chat/standInLinks";
import { repairBeforeSanitize } from "#connect/chat/standInRepair";
import { DISCORD_MAX_UNBROKEN_RUN, standInDocument } from "#connect/chat/standIns";
import { documentVoiceMemoStandIns } from "#voiceMemos/headlines";

const ROOT_URL = "https://shared.reintersect.test/connect/conn_1/key_1";
const VIEW_URL = `${ROOT_URL}?message=message_1#chat-message_1`;
const LINK = `${ROOT_URL}?message=message_1&from=slack_card#chat-message_1`;
const CONVERSATION_URL = `${ROOT_URL}/c/post_shared`;
const VIEW_LABEL = "View in Reintersect";
const MESSAGE_STAND_IN = "A message that only shows in Reintersect.";
const OTHER_STAND_IN = "Something that only shows in Reintersect";

const scope: ViewerDocumentScope = {
  teamId: "team_launch",
  sharedIds: HashSet.make("post_shared"),
  calls: HashMap.empty(),
  decisions: HashMap.empty(),
  conversationUrl: (postId) => `${ROOT_URL}/c/${postId}`,
};

interface PreparedOptions {
  readonly provider: ConnectChatProvider;
  readonly content: JSONContent;
  readonly titled?: boolean;
  readonly voiceMemos?: HashMap.HashMap<string, string>;
}

const prepared = ({
  provider,
  content,
  titled = false,
  voiceMemos = HashMap.empty(),
}: PreparedOptions) =>
  standInDocument({
    document: withConversationLinks({
      document: sanitizeViewerDocument(scope, repairBeforeSanitize(content)),
      conversationUrl: scope.conversationUrl,
    }),
    viewUrl: LINK,
    provider,
    voiceMemos,
    titled,
  });

const toSlack = (content: JSONContent) =>
  tiptapToSlack({
    type: "comments",
    content: prepared({ provider: "slack", content }),
    viewUrl: VIEW_URL,
  });

const toDiscord = (content: JSONContent) =>
  tiptapToDiscord({
    type: "comments",
    content: prepared({ provider: "discord", content }),
    viewUrl: VIEW_URL,
  });

const slackBlocks = (content: JSONContent) => JSON.stringify(toSlack(content).blocks);

const slackLink = (url: string, text: string) => JSON.stringify({ type: "link", url, text });

const discordLink = (url: string, text: string) => `[${text}](<${url}>)`;

const lone = (...nodes: ReadonlyArray<JSONContent>) => documentNode(nodes);

const emptyTable = {
  type: "table",
  content: [{ type: "tableRow", content: [{ type: "tableCell", content: [paragraphNode()] }] }],
};

describe("a mention the other app could not name", () => {
  it("reads @someone when a person mention carries no name", () => {
    const content = lone(
      paragraphNode([
        textNode("Ping "),
        { type: "mention", attrs: { itemType: "person", id: "member_1", text: null } },
      ]),
    );

    expect(slackBlocks(content)).toContain(JSON.stringify({ type: "text", text: "@someone" }));
    expect(toDiscord(content).content).toContain("Ping @someone");
  });

  it("keeps the name a malformed mention still carries and falls back to @someone", () => {
    const content = lone(
      paragraphNode([
        { type: "mention", attrs: { text: "Ada" } },
        textNode(" and "),
        { type: "mention", attrs: {} },
      ]),
    );

    expect(toDiscord(content).content).toContain("@Ada and @someone");
    expect(slackBlocks(content)).toContain("@someone");
  });

  it("leaves a malformed conversation mention out so no hidden title crosses", () => {
    const content = lone(
      paragraphNode([
        textNode("See "),
        { type: "mention", attrs: { itemType: "post", text: "Secret roadmap" } },
      ]),
    );

    expect(slackBlocks(content)).not.toContain("Secret roadmap");
    expect(toDiscord(content).content).not.toContain("Secret roadmap");
  });
});

describe("a conversation mention the link can open", () => {
  it("is named and linked to its page in both apps", () => {
    const content = lone(
      paragraphNode([
        textNode("As agreed in "),
        makeMentionNode({
          itemType: "post",
          id: MentionIdSchema.make("post_shared"),
          text: "Pricing page",
          emoji: null,
          contextLabel: null,
        }),
      ]),
    );

    expect(slackBlocks(content)).toContain(slackLink(CONVERSATION_URL, "Pricing page"));
    expect(toDiscord(content).content).toContain(discordLink(CONVERSATION_URL, "Pricing page"));
  });
});

describe("a reference the other app has no card for", () => {
  it("keeps its link as a plain link when it carries a URL", () => {
    const content = lone(
      paragraphNode([
        textNode("Notes: "),
        {
          type: "externalReference",
          attrs: {
            provider: "notion",
            identifier: "page-1",
            url: "https://notion.so/launch-notes",
            title: "Launch notes",
          },
        },
      ]),
      {
        type: "referenceBlock",
        attrs: {
          provider: "linear",
          identifier: "ENG-1",
          url: "https://example.com/not-linear",
          title: null,
        },
      },
    );
    const slack = slackBlocks(content);
    const discord = toDiscord(content).content;

    expect(slack).toContain(slackLink("https://notion.so/launch-notes", "Launch notes"));
    expect(slack).toContain("https://example.com/not-linear");
    expect(discord).toContain(discordLink("https://notion.so/launch-notes", "Launch notes"));
    expect(discord).toContain("<https://example.com/not-linear>");
  });

  it("becomes the message stand-in when nothing of it can be shown", () => {
    const content = lone({ type: "referenceBlock", attrs: { provider: "notion" } });

    expect(slackBlocks(content)).toContain(slackLink(LINK, VIEW_LABEL));
    expect(toSlack(content).text).toContain(MESSAGE_STAND_IN);
    expect(toDiscord(content).content).toContain(
      `${MESSAGE_STAND_IN} ${discordLink(LINK, VIEW_LABEL)}`,
    );
  });
});

describe("a block the other app has no case for", () => {
  const content = lone(
    paragraphNode([textNode("Before")]),
    {
      type: "details",
      content: [
        { type: "detailsSummary", content: [textNode("More")] },
        { type: "detailsContent", content: [paragraphNode([textNode("Hidden")])] },
      ],
    },
    { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
    { type: "agentBlock", attrs: { kind: "decision", id: "decision_1" } },
    { type: "agentBlock", attrs: { kind: "chat", id: "chat_1" } },
    { type: "futureWidget", attrs: {} },
    paragraphNode([textNode("See "), { type: "futureChip", attrs: {} }]),
  );
  const labels = [
    "A collapsed section",
    "An agent run",
    "A decision draft",
    "An agent chat",
    OTHER_STAND_IN,
  ];

  it("reads as one named line with the message link in Slack", () => {
    const rendering = toSlack(content);
    const blocks = JSON.stringify(rendering.blocks);

    expect(rendering.unsupportedNodes).toEqual([]);
    expect(Array.filter(labels, (label) => !blocks.includes(`${label} · `))).toEqual([]);
    expect(blocks.split(slackLink(LINK, VIEW_LABEL))).toHaveLength(labels.length + 1);
    expect(blocks).toContain(slackLink(LINK, OTHER_STAND_IN));
    expect(blocks).not.toContain("Hidden");
    expect(blocks).not.toContain("Some of this only renders in Reintersect");
  });

  it("reads as one named line with the message link in Discord", () => {
    const rendering = toDiscord(content);
    const missing = Array.filter(
      labels,
      (label) => !rendering.content.includes(`${label} · ${discordLink(LINK, VIEW_LABEL)}`),
    );

    expect(rendering.lossy).toBe(false);
    expect(missing).toEqual([]);
    expect(rendering.content).toContain(`See ${discordLink(LINK, OTHER_STAND_IN)}`);
    expect(rendering.content).not.toContain("Hidden");
  });

  it("links an unfinished media embed to the page it points at", () => {
    const media = lone({ type: "mediaPlaceholder", attrs: { url: "https://example.com/clip" } });

    expect(slackBlocks(media)).toContain(
      slackLink("https://example.com/clip", "https://example.com/clip"),
    );
    expect(toDiscord(media).content).toContain("<https://example.com/clip>");
  });
});

describe("a message with nothing the other app can show", () => {
  it.each([
    ["an empty table", lone(emptyTable)],
    ["a lone divider", lone({ type: "horizontalRule" })],
    ["an upload that never finished", lone({ type: "imagePlaceholder" })],
    ["an empty code block", lone({ type: "codeBlock", content: [] })],
    ["blank lines", lone(paragraphNode(), paragraphNode([textNode("   ")]))],
  ])("posts the stand-in line instead of (empty) for %s", (_, content) => {
    const slack = toSlack(content);
    const discord = toDiscord(content);

    expect(slack.text).toContain(MESSAGE_STAND_IN);
    expect(JSON.stringify(slack.blocks)).toContain(slackLink(LINK, VIEW_LABEL));
    expect(JSON.stringify(slack)).not.toContain("(empty)");
    expect(discord.content).toContain(`${MESSAGE_STAND_IN} ${discordLink(LINK, VIEW_LABEL)}`);
    expect(discord.content).not.toContain("(empty)");
  });

  it("leaves an empty body alone under a title that shows", () => {
    const content = lone(paragraphNode());

    expect(prepared({ provider: "slack", content, titled: true })).toEqual(content);
  });

  it("cuts one unbroken run so Discord never drops the whole message", () => {
    const content = lone(paragraphNode([textNode("x".repeat(3000))]));
    const discord = toDiscord(content);

    expect(discord.content).toContain(`${"x".repeat(DISCORD_MAX_UNBROKEN_RUN)}…`);
    expect(discord.content).not.toContain("x".repeat(DISCORD_MAX_UNBROKEN_RUN + 1));
    expect(discord.content).not.toContain("(empty)");
    expect(slackBlocks(content)).toContain("x".repeat(3000));
  });
});

describe("a video moment", () => {
  const moment = {
    type: "videoMoment",
    attrs: { assetId: "file_1", timeMs: 83_000, label: "Demo" },
  };
  const content = lone(
    paragraphNode([
      textNode("Watch "),
      moment,
      textNode(" and "),
      {
        type: "videoMoment",
        attrs: { assetId: "file_hidden", timeMs: 5000, label: "Other" },
      },
    ]),
  );
  const file = {
    kind: "video" as const,
    name: "demo.mp4",
    mimeType: "video/mp4",
    size: 2048,
    url: "https://backend.reintersect.test/assets/file_1",
    posterUrl: null,
    durationMs: 90_000,
  };

  it("links to the message with the moment when the footer is a message permalink", () => {
    const files = { file_1: { ...file, viewerUrl: VIEW_URL } };
    const linked = withMomentLinks({ document: content, viewUrl: VIEW_URL, files });
    const momentUrl = `${ROOT_URL}?video=file_1&t=83&message=message_1#chat-message_1`;

    expect(
      JSON.stringify(
        tiptapToSlack({ type: "comments", content: linked, viewUrl: VIEW_URL }).blocks,
      ),
    ).toContain(slackLink(momentUrl, "1:23"));
    expect(
      tiptapToDiscord({ type: "comments", content: linked, viewUrl: VIEW_URL }).content,
    ).toContain(`Watch ${discordLink(momentUrl, "1:23")} and 0:05`);
  });

  it("renders a conversation's moment exactly as before", () => {
    const files = { file_1: { ...file, viewerUrl: CONVERSATION_URL } };
    const linked = withMomentLinks({ document: content, viewUrl: CONVERSATION_URL, files });
    const slack = { ...EMPTY_SLACK_RESOURCES, files };
    const discord = { ...EMPTY_DISCORD_RESOURCES, files };

    expect(
      tiptapToSlack({
        type: "posts",
        content: linked,
        viewUrl: CONVERSATION_URL,
        resources: slack,
      }),
    ).toEqual(
      tiptapToSlack({ type: "posts", content, viewUrl: CONVERSATION_URL, resources: slack }),
    );
    expect(
      tiptapToDiscord({
        type: "posts",
        content: linked,
        viewUrl: CONVERSATION_URL,
        resources: discord,
      }),
    ).toEqual(
      tiptapToDiscord({ type: "posts", content, viewUrl: CONVERSATION_URL, resources: discord }),
    );
  });
});

describe("an album past four photos", () => {
  it("shows four images and names the fifth with the message link", () => {
    const names = ["a", "b", "c", "d", "e"];
    const content = lone(
      ...Array.map(names, (name) => ({
        type: "image",
        attrs: { id: `file_${name}`, src: `file_${name}`, alt: null, title: `${name}.png` },
      })),
    );
    const files = Record.fromEntries(
      Array.map(
        names,
        (name) =>
          [
            `file_${name}`,
            {
              kind: "image" as const,
              name: `${name}.png`,
              mimeType: "image/png",
              size: 1024,
              url: `https://backend.reintersect.test/assets/file_${name}`,
              posterUrl: null,
              durationMs: null,
              viewerUrl: VIEW_URL,
            },
          ] as const,
      ),
    );
    const rendering = tiptapToSlack({
      type: "comments",
      content: prepared({ provider: "slack", content }),
      viewUrl: VIEW_URL,
      resources: { ...EMPTY_SLACK_RESOURCES, files },
    });

    expect(Array.filter(rendering.blocks, ({ type }) => type === "image")).toHaveLength(4);
    expect(JSON.stringify(rendering.blocks)).toContain(slackLink(VIEW_URL, "image: e.png"));
  });
});

describe("a voice memo", () => {
  const memo = (id: string) =>
    voiceMemoNode({
      id,
      durationMs: 102_000,
      peaks: [0.2, 0.9],
      mimeType: "audio/webm",
      size: 48_000,
    });
  const content = lone(
    paragraphNode([textNode("Listen")]),
    memo("upload_ready"),
    memo("upload_pending"),
  );
  const memoRows = Layer.succeed(PrismaService, {
    voiceMemo: {
      findMany: () =>
        Effect.succeed([
          {
            fileUploadId: "upload_ready",
            status: "ready",
            summary: {
              version: 1,
              headline: "Pricing floor for Acme",
              gist: "The floor stays at forty.",
              topics: [],
              items: [],
            },
          },
          { fileUploadId: "upload_pending", status: "transcribing", summary: null },
        ]),
    },
  } as never);
  const READY = "Voice memo (1:42) · Pricing floor for Acme";
  const PENDING = "Voice memo (1:42)";
  const memoStandIns = documentVoiceMemoStandIns({ teamId: scope.teamId, documents: [content] });

  it.effect("names the memo by its headline in Slack and links the message, never the audio", () =>
    Effect.gen(function* () {
      const voiceMemos = yield* memoStandIns;
      const rendering = tiptapToSlack({
        type: "comments",
        content: prepared({ provider: "slack", content, voiceMemos }),
        viewUrl: VIEW_URL,
      });
      const blocks = JSON.stringify(rendering.blocks);

      expect(blocks).toContain(`${READY} · `);
      expect(blocks).toContain(`${PENDING} · `);
      expect(blocks.split(slackLink(LINK, VIEW_LABEL))).toHaveLength(3);
      expect(blocks).not.toContain(OTHER_STAND_IN);
      expect(JSON.stringify(rendering)).not.toMatch(/upload_|audio\//u);
    }).pipe(Effect.provide(memoRows)),
  );

  it.effect(
    "names the memo by its headline in Discord and links the message, never the audio",
    () =>
      Effect.gen(function* () {
        const voiceMemos = yield* memoStandIns;
        const rendering = tiptapToDiscord({
          type: "comments",
          content: prepared({ provider: "discord", content, voiceMemos }),
          viewUrl: VIEW_URL,
        });

        expect(rendering.content).toContain(`${READY} · ${discordLink(LINK, VIEW_LABEL)}`);
        expect(rendering.content).toContain(`${PENDING} · ${discordLink(LINK, VIEW_LABEL)}`);
        expect(rendering.content).not.toContain(OTHER_STAND_IN);
        expect(rendering.content).not.toMatch(/upload_|audio\//u);
      }).pipe(Effect.provide(memoRows)),
  );

  it("reads Voice memo (m:ss) when no memo row is known, and is enough to show alone", () => {
    const alone = lone(memo("upload_unknown"));

    expect(toDiscord(alone).content).toContain(`${PENDING} · ${discordLink(LINK, VIEW_LABEL)}`);
    expect(toDiscord(alone).content).not.toContain(MESSAGE_STAND_IN);
    expect(slackBlocks(alone)).toContain(`${PENDING} · `);
    expect(slackBlocks(alone)).toContain(slackLink(LINK, VIEW_LABEL));
    expect(toSlack(alone).text).not.toContain(MESSAGE_STAND_IN);
  });
});
