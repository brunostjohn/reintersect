import type { JSONContent } from "@tiptap/core";
import type { StructuringMessageRow } from "#circleChat/load/messages";
import { describe, expect, it } from "@effect/vitest";
import { modelText } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { describeRows } from "#circleChat/load/descriptions";
import { toStructuringMessage } from "#circleChat/load/messages";

const SENT_AT = new Date("2026-10-22T09:00:00.000Z");

const text = (value: string): JSONContent => ({ type: "text", text: value });

const doc = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "doc",
  content: [...content],
});

const paragraph = (...content: ReadonlyArray<JSONContent>): JSONContent => ({
  type: "paragraph",
  content: [...content],
});

interface RowOptions {
  readonly id: string;
  readonly content?: JSONContent;
  readonly attachments?: StructuringMessageRow["attachments"];
}

const row = ({
  id,
  content = doc(paragraph(text("look"))),
  attachments = [],
}: RowOptions): StructuringMessageRow => ({
  id,
  teamId: "team-1",
  postId: "post-1",
  filing: "machine",
  content: content as StructuringMessageRow["content"],
  createdAt: SENT_AT,
  saidAt: null,
  editedAt: null,
  replyToMessageId: null,
  repliesToId: null,
  author: {
    id: "actor-ada",
    kind: "member",
    displayName: null,
    member: {
      id: "ada",
      userId: "user-ada",
      user: { name: "Ada", firstName: null, lastName: null },
    },
  },
  reactions: [],
  attachments,
  voiceMemos: [],
  connectReplica: null,
  chatArchiveMessage: null,
});

const IMAGE_ROW = row({
  id: "m-image",
  attachments: [
    { id: "upload-image", fileName: "IMG_2041.png", mimeType: "image/png" },
    { id: "upload-new", fileName: "IMG_2042.png", mimeType: "image/png" },
  ],
});

const DOC_ROW = row({
  id: "m-doc",
  attachments: [{ id: "upload-doc", fileName: "limits.pdf", mimeType: "application/pdf" }],
});

const BLOCK_ROW = row({
  id: "m-blocks",
  content: doc(
    paragraph(text("approve please")),
    {
      type: "integrationBlock",
      attrs: {
        blockId: "block_1",
        appId: "app_1",
        blockType: "approval",
        title: "Deploy approval",
        summary: "Approve the deploy",
      },
    },
    { type: "agentBlock", attrs: { kind: "run", id: "run_1" } },
    { type: "agentBlock", attrs: { kind: "decision", id: "decision_1" } },
    {
      type: "poll",
      attrs: {
        id: "poll_1",
        question: "Which day works?",
        options: [
          { id: "mon", label: "Monday" },
          { id: "tue", label: "Tuesday" },
        ],
        allowMultiple: false,
        closesAt: null,
        published: true,
      },
    },
  ),
});

const REFERENCE_ROW = row({
  id: "m-refs",
  content: doc(
    paragraph(text("see "), {
      type: "externalReference",
      attrs: {
        provider: "github",
        identifier: "reintersect/reintersect#2118",
        url: "https://github.com/reintersect/reintersect/pull/2118",
        title: null,
      },
    }),
  ),
});

const makeTables = () => ({
  fileUploadDerivative: {
    findMany: vi.fn(() =>
      Effect.succeed([
        {
          fileUploadId: "upload-image",
          caption: "A sign-in form with an error banner",
          ocrText: "Session expired.\nSign in again?",
          extractedText: "",
        },
        {
          fileUploadId: "upload-doc",
          caption: "",
          ocrText: "",
          extractedText: "Teams over 50 seats\n\nneed approval",
        },
      ]),
    ),
  },
  integrationBlock: {
    findMany: vi.fn(() =>
      Effect.succeed([{ id: "block_1", treeText: "Deploy api to production\n2 of 3 approved" }]),
    ),
  },
  referenceOccurrence: {
    findMany: vi.fn(() =>
      Effect.succeed([
        {
          replyId: "m-refs",
          externalRef: "github:reintersect/reintersect#2118",
          provider: "Github",
          resource: {
            title: "Fix login redirect",
            description: "Stops the sign-in loop",
            restricted: false,
          },
        },
        {
          replyId: "m-refs",
          externalRef: "github:private/repo#4",
          provider: "Github",
          resource: { title: "Private plan", description: "Private details", restricted: true },
        },
        {
          replyId: "m-refs",
          externalRef: "reintersect:post:post_9",
          provider: "Reintersect",
          resource: { title: "Another circle's plan", description: "Theirs", restricted: false },
        },
      ]),
    ),
  },
  referenceContext: {
    findMany: vi.fn(() =>
      Effect.succeed([
        {
          commentId: "m-refs",
          externalRef: "reintersect:post:post_9",
          line: "The plan this fix follows",
        },
      ]),
    ),
  },
  memberAgentConversation: {
    findMany: vi.fn(() =>
      Effect.succeed([
        {
          id: "run_1",
          title: "Fix the flaky export test",
          state: { hasError: false, ongoingStreamId: "stream-1", generationRequestedAt: null },
        },
      ]),
    ),
  },
});

const provideTables = (tables: ReturnType<typeof makeTables>) =>
  Effect.provide(Layer.succeed(PrismaService, tables as never));

describe("describeRows", () => {
  it.effect("asks nothing of the database for messages with nothing to describe", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const [described] = yield* describeRows([row({ id: "m-plain" })]);

      expect(described?.described).toEqual({ attachments: [], blocks: [] });
      expect(tables.fileUploadDerivative.findMany).not.toHaveBeenCalled();
      expect(tables.integrationBlock.findMany).not.toHaveBeenCalled();
      expect(tables.referenceOccurrence.findMany).not.toHaveBeenCalled();
      expect(tables.referenceContext.findMany).not.toHaveBeenCalled();
      expect(tables.memberAgentConversation.findMany).not.toHaveBeenCalled();
    }).pipe(provideTables(tables));
  });

  it.effect("describes an image by its caption and the text read from it", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const [described] = yield* describeRows([IMAGE_ROW]);

      expect(described?.described.attachments).toEqual([
        {
          kind: "image",
          name: "IMG_2041.png",
          caption: "A sign-in form with an error banner",
          text: "Session expired. Sign in again?",
        },
        { kind: "image", name: "IMG_2042.png" },
      ]);
    }).pipe(provideTables(tables));
  });

  it.effect("describes a document by an excerpt of its extracted text", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const [described] = yield* describeRows([DOC_ROW]);

      expect(described?.described.attachments).toEqual([
        { kind: "file", name: "limits.pdf", text: "Teams over 50 seats need approval" },
      ]);
    }).pipe(provideTables(tables));
  });

  it.effect("describes app, run, decision and poll blocks", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const [described] = yield* describeRows([BLOCK_ROW]);

      expect(described?.described.blocks).toEqual([
        {
          kind: "app",
          title: "Deploy approval",
          summary: "Deploy api to production 2 of 3 approved",
        },
        { kind: "run", title: "Fix the flaky export test", summary: "running" },
        { kind: "decision" },
        { kind: "poll", title: "Which day works?", summary: "Monday; Tuesday" },
      ]);
      expect(tables.memberAgentConversation.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            id: { in: ["run_1"] },
            deletedAt: null,
            organization: { Team: { some: { id: "team-1" } } },
          },
        }),
      );
    }).pipe(provideTables(tables));
  });

  it.effect("keeps a restricted record and another circle's title out of a reference", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const [described] = yield* describeRows([REFERENCE_ROW]);

      expect(described?.described.blocks).toEqual([
        { kind: "reference", title: "Fix login redirect", summary: "Stops the sign-in loop" },
        { kind: "reference", summary: "The plan this fix follows" },
      ]);
    }).pipe(provideTables(tables));
  });

  it.effect("carries the descriptions into the message the models read", () => {
    const tables = makeTables();

    return Effect.gen(function* () {
      const rows = yield* describeRows([IMAGE_ROW, BLOCK_ROW]);
      const [image, blocks] = rows.map((described) => toStructuringMessage(described).message);

      expect(image === undefined ? "" : modelText(image)).toBe(
        'look\n[image] A sign-in form with an error banner; text: "Session expired. Sign in again?"',
      );
      expect(blocks?.blocks).toHaveLength(4);
      expect(toStructuringMessage(IMAGE_ROW).message).not.toHaveProperty("blocks");
      expect(toStructuringMessage(IMAGE_ROW).message.attachments).toEqual([
        { kind: "image", name: "IMG_2041.png" },
        { kind: "image", name: "IMG_2042.png" },
      ]);
    }).pipe(provideTables(tables));
  });
});
