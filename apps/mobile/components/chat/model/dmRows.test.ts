/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import type { HostedBlock } from "@/components/blocks/host/types";
import type { DmMessageSource } from "./dmSources";
import type { TrayFileSource } from "./rowContent";
import { m } from "@reintersect/copy/messages";
import { dmChatRow, dmChatRows, dmMessageRow, isMemberMessage } from "./dmRows";

jest.mock("@reintersect/effect/schema", () => jest.requireActual("./jestMocks").effectSchemaMock());
jest.mock("@reintersect/zero/helpers", () => jest.requireActual("./jestMocks").zeroHelpersMock());
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("./jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("./jestMocks").tiptapValidatorsMock(),
);
jest.mock("@reintersect/zero/mutations", () =>
  jest.requireActual("./jestMocks").zeroMutationsMock(),
);

const VIEWER = "member-theo";
const PARTNER = "member-kai";
const CONTEXT = { viewerId: VIEWER };
const AT = Date.parse("2026-10-11T09:00:00.000Z");

const member = (id: string, firstName: string) => ({
  id,
  user: { id: `user-${id}`, firstName, lastName: "Example", name: `${firstName} Example` },
});

const paragraph = (value: string): JSONContent => ({
  type: "paragraph",
  content: [{ type: "text", text: value }],
});

const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

const image = (id: string): JSONContent => ({ type: "image", attrs: { id, src: id } });

const file = (id: string): TrayFileSource => ({
  id,
  fileName: `${id}.png`,
  mimeType: "image/png",
  fileSize: 1024,
  objectUrl: `uploads/${id}`,
  width: null,
  height: null,
  blurhash: null,
  pageCount: null,
  renderedPageCount: 0,
  imageAnimated: null,
});

const message = (overrides: Partial<DmMessageSource> = {}): DmMessageSource => ({
  id: "dm-1",
  kind: "message",
  content: doc(paragraph("hey")),
  createdAt: AT,
  updatedAt: AT,
  editedAt: null,
  fromMemberId: PARTNER,
  toMemberId: VIEWER,
  fromMember: member(PARTNER, "Kai"),
  callId: null,
  systemData: null,
  call: null,
  replyToMessageId: null,
  replyToMessage: null,
  attachments: [],
  reactions: [],
  ...overrides,
});

describe("dmMessageRow body and tray", () => {
  it.each([
    {
      name: "keeps inline images when the message has no linked uploads yet",
      attachments: [],
      body: doc(paragraph("look"), image("upload-1"), image("upload-2")),
      tray: [],
    },
    {
      name: "moves linked uploads into the tray",
      attachments: [file("upload-1"), file("upload-2")],
      body: doc(paragraph("look")),
      tray: ["upload-1", "upload-2"],
    },
    {
      name: "only strips the uploads that are linked",
      attachments: [file("upload-2")],
      body: doc(paragraph("look"), image("upload-1")),
      tray: ["upload-2"],
    },
  ])("$name", ({ attachments, body, tray }) => {
    const row = dmMessageRow(
      message({
        content: doc(paragraph("look"), image("upload-1"), image("upload-2")),
        attachments,
      }),
      CONTEXT,
    );

    expect(row.content).toEqual(body);
    expect(row.attachments.map(({ view }) => view.fileUploadId)).toEqual(tray);
    expect(row.plainText).toBe("look");
  });

  it.each([
    {
      name: "a GIF on its own",
      content: doc({ type: "image", attrs: { src: "https://media.klipy.com/a.gif" } }),
      isGif: true,
    },
    { name: "an uploaded photo", content: doc(image("upload-1")), isGif: false },
    { name: "text", content: doc(paragraph("hi")), isGif: false },
  ])("tells $name apart for GIF rendering", ({ content, isGif }) => {
    expect(dmMessageRow(message({ content }), CONTEXT).isGif).toBe(isGif);
  });
});

describe("dmMessageRow identity and replies", () => {
  it("maps a DM to a direct chat row keyed by its id", () => {
    const row = dmMessageRow(message(), CONTEXT);

    expect(row).toMatchObject({
      kind: "message",
      entryId: "dm-1",
      messageId: "dm-1",
      filing: { kind: "direct" },
      conversation: null,
      replyTo: null,
      author: { shortName: "Kai", isViewer: false },
    });
  });

  it("marks the viewer's own messages", () => {
    const row = dmMessageRow(
      message({ fromMemberId: VIEWER, fromMember: member(VIEWER, "Theo") }),
      CONTEXT,
    );

    expect(row.author.isViewer).toBe(true);
  });

  it.each([
    {
      name: "a loaded target",
      replyToMessage: {
        id: "dm-0",
        content: doc(paragraph("lunch?"), image("upload-9")),
        fromMemberId: VIEWER,
        fromMember: member(VIEWER, "Theo"),
      },
      expected: {
        kind: "message",
        messageId: "dm-0",
        streamEntryId: "dm-0",
        snippet: "lunch?",
        attachmentCount: 1,
        author: { shortName: "Theo", isViewer: true },
      },
    },
    {
      name: "a deleted target",
      replyToMessage: null,
      expected: { kind: "unavailable", messageId: "dm-0" },
    },
  ])("points an inline reply at $name", ({ replyToMessage, expected }) => {
    const row = dmMessageRow(message({ replyToMessageId: "dm-0", replyToMessage }), CONTEXT);

    expect(row.replyTo).toMatchObject(expected);
  });

  it("groups reactions by emoji", () => {
    const row = dmMessageRow(
      message({
        reactions: [
          { id: "r1", emoji: "👍", member: member(VIEWER, "Theo") },
          { id: "r2", emoji: "👍", member: member(PARTNER, "Kai") },
          { id: "r3", emoji: "🎉", member: member(VIEWER, "Theo") },
        ],
      }),
      CONTEXT,
    );

    expect(row.reactions.map(({ emoji, actors }) => [emoji, actors.length])).toEqual([
      ["👍", 2],
      ["🎉", 1],
    ]);
  });
});

const CALL = {
  status: "ended" as const,
  ringOutcome: "missed" as const,
  startedAt: null,
  durationSeconds: null,
  liveHeadline: null,
  summary: { headline: "Venue booked" },
};

describe("dmChatRow system rows", () => {
  it.each([
    {
      name: "a call row with its phase and call state",
      source: {
        kind: "call" as const,
        callId: "call-1",
        systemData: { type: "call", phase: "missed" },
        call: CALL,
      },
      event: {
        kind: "call",
        callId: "call-1",
        phase: "missed",
        partnerMemberId: PARTNER,
        call: {
          status: "ended",
          ringOutcome: "missed",
          startedAt: null,
          durationSeconds: null,
          headline: "Venue booked",
        },
      },
    },
    {
      name: "a call row before its call loads",
      source: {
        kind: "call" as const,
        callId: "call-1",
        systemData: { type: "call", phase: "started" },
      },
      event: {
        kind: "call",
        callId: "call-1",
        phase: "started",
        partnerMemberId: PARTNER,
        call: null,
      },
    },
    {
      name: "a call row with unreadable data as unsupported",
      source: { kind: "call" as const, callId: "call-1", systemData: { phase: "ringing" } },
      event: { kind: "unsupported", messageKind: "call" },
    },
    {
      name: "a move request with the person asked",
      source: {
        kind: "system" as const,
        callId: null,
        toMember: member(VIEWER, "Theo"),
        systemData: {
          type: "moveRequest",
          moveRequestId: "move-1",
          teamId: "team-1",
          messageCount: 3,
        },
      },
      event: {
        kind: "moveRequest",
        moveRequestId: "move-1",
        teamId: "team-1",
        messageCount: 3,
        counterpart: expect.objectContaining({ shortName: "Theo", isViewer: true }),
      },
    },
    {
      name: "a move link with the conversation it points to",
      source: {
        kind: "moveLink" as const,
        callId: null,
        systemData: {
          type: "moveLink",
          moveRequestId: "move-1",
          teamId: "team-1",
          postId: "post-1",
          messageCount: 3,
        },
      },
      event: {
        kind: "moveLink",
        moveRequestId: "move-1",
        teamId: "team-1",
        postId: "post-1",
        messageCount: 3,
      },
    },
    {
      name: "a move request with unreadable data as unsupported",
      source: { kind: "system" as const, callId: null, systemData: { type: "moveRequest" } },
      event: { kind: "unsupported", messageKind: "system" },
    },
    {
      name: "a move link with unreadable data as unsupported",
      source: { kind: "moveLink" as const, callId: null, systemData: {} },
      event: { kind: "unsupported", messageKind: "moveLink" },
    },
    {
      name: "a move link's data on a system row as unsupported",
      source: {
        kind: "system" as const,
        callId: null,
        systemData: {
          type: "moveLink",
          moveRequestId: "move-1",
          teamId: "team-1",
          postId: "post-1",
          messageCount: 3,
        },
      },
      event: { kind: "unsupported", messageKind: "system" },
    },
  ])("maps $name", ({ source, event }) => {
    expect(dmChatRow(message(source), CONTEXT)).toEqual({
      kind: "system",
      entryId: "dm-1",
      messageId: "dm-1",
      createdAt: AT,
      author: expect.objectContaining({ shortName: "Kai" }),
      event,
      conversation: null,
    });
  });

  it("finds the partner when the viewer placed the call", () => {
    const row = dmChatRow(
      message({
        kind: "call",
        callId: "call-2",
        systemData: { type: "call", phase: "ended" },
        fromMemberId: VIEWER,
        toMemberId: PARTNER,
        fromMember: member(VIEWER, "Theo"),
      }),
      CONTEXT,
    );

    expect(row).toMatchObject({
      kind: "system",
      author: { isViewer: true },
      event: { kind: "call", partnerMemberId: PARTNER },
    });
  });
});

describe("dmChatRow Reintersect replies", () => {
  it("renders an agent message as Reintersect's, never the triggering member's", () => {
    const row = dmChatRow(
      message({
        kind: "agent",
        fromMemberId: VIEWER,
        fromMember: member(VIEWER, "Theo"),
        systemData: { type: "agent", turnId: "turn-1" },
      }),
      CONTEXT,
    );

    expect(row).toMatchObject({
      kind: "message",
      plainText: "hey",
      author: { isViewer: false, identity: { kind: "agent" } },
    });
  });
});

const APP_DATA = {
  type: "app",
  appId: "app-tracker",
  installId: "install-tracker",
  invocationId: "invocation-1",
};

const TRACKER = { id: "app-tracker", name: "Tracker", iconAssetId: null };

describe("dmChatRow app replies", () => {
  it("renders an app's reply as a message from the app, with its content and block", () => {
    const integrationBlocks = [{ id: "block-1" }] as unknown as ReadonlyArray<HostedBlock>;
    const source = message({
      kind: "system",
      fromMemberId: VIEWER,
      toMemberId: PARTNER,
      fromMember: member(VIEWER, "Theo"),
      systemData: APP_DATA,
      appInvocationResult: { app: TRACKER },
      integrationBlocks,
    });

    expect(dmChatRow(source, CONTEXT)).toMatchObject({
      kind: "message",
      messageId: "dm-1",
      plainText: "hey",
      integrationBlocks,
      author: {
        actorId: "install-tracker",
        name: "Tracker",
        isViewer: false,
        identity: { kind: "app", id: "install-tracker", name: "Tracker", streamId: null },
      },
    });
    expect(isMemberMessage(dmMessageRow(source, CONTEXT))).toBe(false);
  });

  it("names an app that has not loaded yet as an unknown app", () => {
    expect(dmChatRow(message({ kind: "system", systemData: APP_DATA }), CONTEXT)).toMatchObject({
      kind: "message",
      author: {
        name: m.chat_app_actions_unknown_app(),
        identity: { kind: "app", id: "install-tracker" },
      },
    });
  });

  it("names the app on a reply to its message", () => {
    const row = dmMessageRow(
      message({
        replyToMessageId: "dm-0",
        replyToMessage: {
          id: "dm-0",
          kind: "system",
          content: doc(paragraph("Deployed")),
          fromMemberId: PARTNER,
          fromMember: member(PARTNER, "Kai"),
          systemData: APP_DATA,
          appInvocationResult: { app: TRACKER },
        },
      }),
      CONTEXT,
    );

    expect(row.replyTo).toMatchObject({
      kind: "message",
      snippet: "Deployed",
      author: { name: "Tracker", isViewer: false, identity: { kind: "app" } },
    });
  });
});

describe("isMemberMessage", () => {
  it("tells a person's message from Reintersect's reply", () => {
    expect(isMemberMessage(dmMessageRow(message(), CONTEXT))).toBe(true);
    expect(isMemberMessage(dmMessageRow(message({ kind: "agent" }), CONTEXT))).toBe(false);
  });
});

describe("dmChatRows ordering", () => {
  it("orders by time, then id for messages sent in the same millisecond", () => {
    const rows = dmChatRows(
      [
        message({ id: "dm-c", createdAt: AT + 1 }),
        message({ id: "dm-b", createdAt: AT }),
        message({ id: "dm-a", createdAt: AT }),
      ],
      CONTEXT,
    );

    expect(rows.map(({ entryId }) => entryId)).toEqual(["dm-a", "dm-b", "dm-c"]);
  });
});
