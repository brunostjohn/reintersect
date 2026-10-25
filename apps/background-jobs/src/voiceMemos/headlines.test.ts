import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  documentNode,
  paragraphNode,
  textNode,
  voiceMemoNode,
} from "@reintersect/tiptap/isomorphic";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, HashMap, Layer, Option } from "effect";
import { documentVoiceMemoHeadlines, voiceMemoHeadline } from "./headlines.ts";

const ATTRS = {
  id: "upload-memo",
  durationMs: 102_000,
  peaks: [],
  mimeType: "audio/webm",
  size: 1,
};

const SUMMARY = {
  version: 1,
  headline: "Pricing floor for Acme",
  gist: "The floor stays at forty.",
  topics: [],
  items: [],
};

const memo = (status: string, summary: unknown = SUMMARY) =>
  Option.some({ fileUploadId: ATTRS.id, status, summary });

const document = documentNode([paragraphNode([textNode("Listen")]), voiceMemoNode(ATTRS)]);

const memoRows = (rows: ReadonlyArray<unknown>) =>
  Layer.succeed(PrismaService, {
    voiceMemo: { findMany: () => Effect.succeed(rows) },
  } as never);

describe("voiceMemoHeadline", () => {
  it("reads a ready memo as its headline", () => {
    expect(voiceMemoHeadline({ attrs: ATTRS, memo: memo("ready") })).toBe("Pricing floor for Acme");
  });

  it("reads anything else as the memo and its length", () => {
    expect(voiceMemoHeadline({ attrs: ATTRS, memo: Option.none() })).toBe("Voice memo (1:42)");
    expect(voiceMemoHeadline({ attrs: ATTRS, memo: memo("pending") })).toBe("Voice memo (1:42)");
    expect(voiceMemoHeadline({ attrs: ATTRS, memo: memo("ready", null) })).toBe(
      "Voice memo (1:42)",
    );
    expect(
      voiceMemoHeadline({ attrs: ATTRS, memo: memo("ready", { ...SUMMARY, headline: "  " }) }),
    ).toBe("Voice memo (1:42)");
  });
});

describe("documentVoiceMemoHeadlines", () => {
  it.effect("keeps the agent marker out of human text, ready or not", () =>
    Effect.gen(function* () {
      const pending = yield* documentVoiceMemoHeadlines({
        organizationId: "org-1",
        documents: [document],
      }).pipe(Effect.provide(memoRows([])));
      const ready = yield* documentVoiceMemoHeadlines({
        organizationId: "org-1",
        documents: [document],
      }).pipe(
        Effect.provide(memoRows([{ fileUploadId: ATTRS.id, status: "ready", summary: SUMMARY }])),
      );

      expect(yield* convertToPlainText("comments", document, { voiceMemos: pending })).toBe(
        "Listen\n\nVoice memo (1:42)",
      );
      expect(yield* convertToPlainText("comments", document, { voiceMemos: ready })).toBe(
        "Listen\n\nPricing floor for Acme",
      );
    }),
  );

  it.effect("skips the lookup when no memo is in the documents", () =>
    Effect.gen(function* () {
      const headlines = yield* documentVoiceMemoHeadlines({
        organizationId: "org-1",
        documents: [documentNode([paragraphNode([textNode("No memo here")])])],
      }).pipe(Effect.provide(Layer.succeed(PrismaService, {} as never)));

      expect(HashMap.size(headlines)).toBe(0);
    }),
  );
});
