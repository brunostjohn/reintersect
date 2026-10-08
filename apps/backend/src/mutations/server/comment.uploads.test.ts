import type { JSONContent } from "@tiptap/core";
import { expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService, testPostId } from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { documentNode, makePollNode } from "@reintersect/tiptap/isomorphic";
import { Clock, Effect } from "effect";
import { BRUNO_CTX, createFileUpload, createServerTestLayer } from "#__test__/index";
import { runInServerTransaction } from "#__test__/serverTransaction";
import { commentServerMutators } from "#mutations/server/comment";

it.effect(
  "keeps published poll attrs when a reply also copies an image",
  Effect.fn(
    function* () {
      const db = yield* PrismaService;

      const source = yield* createFileUpload({
        mimeType: "image/png",
        uploadLocation: "Post",
        locationId: testPostId(0),
      });
      const id = createId();
      const pollId = createId();
      const now = yield* Clock.currentTimeMillis;

      yield* runInServerTransaction(
        commentServerMutators.create.effect({
          args: {
            id,
            postId: testPostId(0),
            eventId: createUlid(now),
            createdAt: now,
            threadSubscriberId: createId(),
            postSubscriberId: createId(),
            content: documentNode([
              makePollNode({
                id: pollId,
                question: "Which day?",
                options: [
                  { id: createId(), label: "Monday" },
                  { id: createId(), label: "Tuesday" },
                ],
                allowMultiple: false,
                closesAt: null,
                published: false,
              }),
              { type: "image", attrs: { id: source.id, src: source.id } },
            ]),
          },
          ctx: BRUNO_CTX,
        }),
      );

      const comment = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({ where: { id } });
      const poll = yield* db.poll.findUniqueOrThrow({ where: { id: pollId } });
      const image = (comment.content as JSONContent).content?.[1];
      const copiedUpload = yield* db.fileUpload.findFirstOrThrow({
        where: { copiedFromId: source.id, uploadLocation: "Comment", locationId: id },
      });

      expect(poll).toMatchObject({ postId: testPostId(0), commentId: id });
      expect(comment.content).toMatchObject({
        content: [{ type: "poll", attrs: { id: pollId, published: true } }, { type: "image" }],
      });
      expect(copiedUpload).toMatchObject({
        copiedFromId: source.id,
        uploadLocation: "Comment",
        locationId: id,
      });
      expect(image).toMatchObject({
        type: "image",
        attrs: { id: copiedUpload.id, src: copiedUpload.id },
      });
      expect(copiedUpload.id).not.toBe(source.id);
    },
    Effect.provide(createServerTestLayer({ seed: true })),
  ),
);
