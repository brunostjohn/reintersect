import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { Effect, Exit, Option } from "effect";
import { NoSuchElementException } from "effect/Cause";
import { createAllDbsLayer, runMutator } from "#__test__/index";
import { NotAllowedException } from "#effect/errors";
import { messageClientMutators } from "#mutations/index";

describe("[zero.client] message.create", () => {
  it.effect(
    "should create a message between two members",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();

        const content = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Hello, Fabia!" }],
            },
          ],
        };

        const mutatorResult = yield* runMutator(messageClientMutators.create, {
          args: {
            id: messageId,
            content,
            toMemberId: FABIA_MEMBER_ID,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdMessage = yield* db.memberChatMessage
          .findFirst({
            where: { id: messageId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdMessage.fromMemberId).toBe(BRUNO_MEMBER_ID);
        expect(createdMessage.toMemberId).toBe(FABIA_MEMBER_ID);
        expect(createdMessage.content).toEqual(content);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should allow messaging yourself",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();

        const content = {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Note to self" }],
            },
          ],
        };

        const mutatorResult = yield* runMutator(messageClientMutators.create, {
          args: {
            id: messageId,
            content,
            toMemberId: BRUNO_MEMBER_ID, // Messaging yourself
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.succeed(undefined));

        const createdMessage = yield* db.memberChatMessage
          .findFirst({
            where: { id: messageId },
          })
          .pipe(Effect.andThen(Option.fromNullable));

        expect(createdMessage.fromMemberId).toBe(BRUNO_MEMBER_ID);
        expect(createdMessage.toMemberId).toBe(BRUNO_MEMBER_ID);
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to message a deactivated member",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const messageId = createId();

        // Create a deactivated member
        const deactivatedUser = yield* db.user.create({
          data: {
            id: "test-deactivated-user",
            name: "Deactivated User",
            email: "deactivated@test.com",
            emailVerified: true,
            firstName: "Deactivated",
            lastName: "User",
          },
        });

        const deactivatedMember = yield* db.member.create({
          data: {
            id: "test-deactivated-member",
            userId: deactivatedUser.id,
            organizationId: REINTERSECT_ORG_ID,
            role: "member",
            deactivated: true,
          },
        });
        yield* db.actor.create({
          data: { id: deactivatedMember.id, kind: "member", memberId: deactivatedMember.id },
        });

        const content = {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Hello?" }] }],
        };

        const mutatorResult = yield* runMutator(messageClientMutators.create, {
          args: {
            id: messageId,
            content,
            toMemberId: deactivatedMember.id,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(
          Exit.fail(
            new NotAllowedException({ message: "You are not allowed to message this member" }),
          ),
        );
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to message a non-existent member",
    Effect.fn(
      function* () {
        const messageId = createId();

        const content = {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Hello?" }] }],
        };

        const mutatorResult = yield* runMutator(messageClientMutators.create, {
          args: {
            id: messageId,
            content,
            toMemberId: "non-existent-member-id",
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        expect(mutatorResult).toStrictEqual(Exit.fail(new NoSuchElementException()));
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );

  it.effect(
    "should fail to message a member from another workspace",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const organization = yield* db.organization.create({ data: { name: "Other workspace" } });
        const recipient = yield* db.member.create({
          data: {
            organizationId: organization.id,
            userId: FABIA_USER_ID,
            role: "member",
          },
        });
        yield* db.actor.create({
          data: { id: recipient.id, kind: "member", memberId: recipient.id },
        });
        const messageId = createId();

        const result = yield* runMutator(messageClientMutators.create, {
          args: {
            id: messageId,
            content: { type: "doc", content: [] },
            toMemberId: recipient.id,
            createdAt: Date.now(),
            conversationId: createId(),
            reverseConversationId: createId(),
          },
          ctx: {
            memberId: BRUNO_MEMBER_ID,
            orgId: REINTERSECT_ORG_ID,
            userId: BRUNO_USER_ID,
          },
        }).pipe(Effect.exit);

        const message = yield* db.memberChatMessage.findUnique({ where: { id: messageId } });

        expect(result).toStrictEqual(Exit.fail(new NoSuchElementException()));
        expect(message).toBeNull();
      },
      Effect.provide(createAllDbsLayer({ seed: true })),
    ),
  );
});
