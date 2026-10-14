import { describe, expect, it } from "@effect/vitest";
import { AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID, PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { AUSTIN_CTX, BRUNO_CTX, createAllDbsLayer, runTransaction, runZQL } from "#__test__/index";
import { editorDraftId } from "#helpers/editorDraft";
import { editorDraftClientMutators } from "#mutations/editorDraft";
import { editorDraftQueries } from "#queries/editorDrafts";

const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const TARGET = { scope: "message" as const, targetId: AUSTIN_MEMBER_ID };

const save = (text: string, ctx = BRUNO_CTX) =>
  runTransaction(
    editorDraftClientMutators.save.effect({
      args: { ...TARGET, teamId: null, content: doc(text), targetReplyId: null },
      ctx,
    }),
  );

const clear = (ctx = BRUNO_CTX) =>
  runTransaction(editorDraftClientMutators.clear.effect({ args: TARGET, ctx }));

const brunoDrafts = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.editorDraft.findMany({ where: { memberId: BRUNO_MEMBER_ID } });
});

describe("[zero.client] editorDraft.save", () => {
  it.effect(
    "stores the draft under an id derived from the member, scope and target",
    () =>
      Effect.gen(function* () {
        yield* save("hello Austin");

        const [draft, ...rest] = yield* brunoDrafts;

        expect(rest).toEqual([]);
        expect(draft?.id).toBe(editorDraftId({ memberId: BRUNO_MEMBER_ID, ...TARGET }));
        expect(draft?.scope).toBe("message");
        expect(draft?.targetId).toBe(AUSTIN_MEMBER_ID);
        expect(draft?.content).toEqual(doc("hello Austin"));
        expect(draft?.internal).toBeNull();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "lets a second device overwrite the same row instead of adding one",
    () =>
      Effect.gen(function* () {
        yield* save("from the laptop");
        yield* save("from the phone");

        const drafts = yield* brunoDrafts;

        expect(drafts).toHaveLength(1);
        expect(drafts[0]?.content).toEqual(doc("from the phone"));
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "keeps each member's draft for the same target apart",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* save("Bruno's words");
        yield* runTransaction(
          editorDraftClientMutators.save.effect({
            args: { ...TARGET, content: doc("Austin's words") },
            ctx: AUSTIN_CTX,
          }),
        );

        const austins = yield* db.editorDraft.findMany({ where: { memberId: AUSTIN_MEMBER_ID } });

        expect((yield* brunoDrafts).map(({ content }) => content)).toEqual([doc("Bruno's words")]);
        expect(austins.map(({ content }) => content)).toEqual([doc("Austin's words")]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("[zero.client] editorDraft.clear", () => {
  it.effect(
    "removes the caller's draft and ignores one that is already gone",
    () =>
      Effect.gen(function* () {
        yield* save("about to send");
        yield* clear();
        yield* clear();

        expect(yield* brunoDrafts).toEqual([]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );

  it.effect(
    "cannot remove another member's draft",
    () =>
      Effect.gen(function* () {
        yield* save("mine");
        yield* clear(AUSTIN_CTX);

        expect(yield* brunoDrafts).toHaveLength(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});

describe("drafts.editor", () => {
  it.effect(
    "returns the caller's draft for a target and nobody else's",
    () =>
      Effect.gen(function* () {
        yield* save("only for Bruno");

        const own = yield* runZQL(editorDraftQueries.editor.fn({ args: TARGET, ctx: BRUNO_CTX }));
        const other = yield* runZQL(
          editorDraftQueries.editor.fn({ args: TARGET, ctx: AUSTIN_CTX }),
        );
        const elsewhere = yield* runZQL(
          editorDraftQueries.editor.fn({
            args: { scope: "agentPrompt", targetId: AUSTIN_MEMBER_ID },
            ctx: BRUNO_CTX,
          }),
        );

        expect(own?.content).toEqual(doc("only for Bruno"));
        expect(other).toBeUndefined();
        expect(elsewhere).toBeUndefined();
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 30_000 },
  );
});
