import type { CallDoItWire, ExecuteCallWindow } from "@reintersect/effect/schema";
import type { SessionCtx } from "@reintersect/zero/helpers";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import {
  appendDoIt,
  claimDoIt,
  isPresentInCall,
  releaseDoIt,
  shareDoIt,
} from "@reintersect/effect/calls";
import { userDisplayName } from "@reintersect/effect/utils";
import { projectAnchorText } from "@reintersect/tiptap/isomorphic";
import { InvalidArgumentException, NotAllowedException } from "@reintersect/zero/effect/errors";
import { ExecutePostNotFoundError } from "@reintersect/zero/mutations";
import { Effect, Option, String } from "effect";
import { callsLiveEnabled } from "#callsLiveFlag";

export const CALL_DO_IT_WINDOW_MAX_MS = 150_000;

export const CALL_DO_IT_TASK_MAX_CHARS = 200;

const notAllowed = (message: string) => new NotAllowedException({ message });

const invalidWindow = (message: string) =>
  new InvalidArgumentException({ argumentName: "call", message });

export const callDoItTask = (note: JSONContent | undefined) =>
  Option.fromNullable(note).pipe(
    Option.map((document) => projectAnchorText(document).replace(/\s+/g, " ").trim()),
    Option.filter(String.isNonEmpty),
    Option.map((task) => task.slice(0, CALL_DO_IT_TASK_MAX_CHARS)),
  );

export interface RequireCallDoItPostOptions {
  readonly postId: string;
  readonly ctx: SessionCtx;
}

export const requireCallDoItPost = Effect.fn("ai.executePost.requireCallDoItPost")(function* ({
  postId,
  ctx,
}: RequireCallDoItPostOptions) {
  const db = yield* PrismaService;

  yield* db.teamMessageBoardPost
    .findFirst({
      where: {
        id: postId,
        team: {
          teamMembers: {
            some: {
              memberId: ctx.memberId,
              disabled: false,
              member: {
                organizationId: ctx.orgId,
                userId: ctx.userId,
                deactivated: false,
                user: { firstName: { not: null }, lastName: { not: null } },
              },
            },
          },
        },
      },
      select: { id: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(new ExecutePostNotFoundError({ postId })),
          onSome: () => Effect.void,
        }),
      ),
    );
});

interface RequireCallItemDoItOptions {
  readonly callId: string;
  readonly itemId: string;
  readonly memberId: string;
}

const requireCallItemDoIt = Effect.fn("ai.executePost.requireCallItemDoIt")(function* ({
  callId,
  itemId,
  memberId,
}: RequireCallItemDoItOptions) {
  const db = yield* PrismaService;

  const item = yield* db.callLiveItem
    .findFirst({
      where: { id: itemId, callId },
      select: { kind: true, status: true, owner: { select: { memberId: true } } },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(item)) return;
  if (item.value.status === "dismissed") return yield* notAllowed("This item was dismissed.");

  const { kind, owner } = item.value;

  if (kind !== "ask" && kind !== "action") {
    return yield* notAllowed("Only asks and actions can go to your agent.");
  }
  if (kind === "action" && owner !== null && owner.memberId !== memberId) {
    return yield* notAllowed("Only the owner of this item can hand it to their agent.");
  }
});

export interface RequireCallDoItOptions {
  readonly window: ExecuteCallWindow;
  readonly postId: string;
  readonly memberId: string;
  readonly organizationId: string;
  readonly note: JSONContent | undefined;
}

export const requireCallDoIt = Effect.fn("ai.executePost.requireCallDoIt")(function* ({
  window,
  postId,
  memberId,
  organizationId,
  note,
}: RequireCallDoItOptions) {
  const db = yield* PrismaService;

  yield* Effect.annotateCurrentSpan({ "call.id": window.callId, "call.echo_id": window.echoId });

  if (window.toMs - window.fromMs > CALL_DO_IT_WINDOW_MAX_MS) {
    return yield* invalidWindow("The call window can be at most 150 seconds.");
  }

  const task = yield* Option.match(callDoItTask(note), {
    onNone: () =>
      Effect.fail(
        new InvalidArgumentException({ argumentName: "note", message: "Say what to do." }),
      ),
    onSome: Effect.succeed,
  });

  const call = yield* db.call
    .findFirst({
      where: { id: window.callId, organizationId, postId },
      select: { id: true, roomName: true, status: true },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.fail(notAllowed("This call isn't on this conversation.")),
          onSome: Effect.succeed,
        }),
      ),
    );

  if (call.status !== "live") return yield* notAllowed("This call has ended.");

  const member = yield* db.member.findUniqueOrThrow({
    where: { id: memberId },
    select: {
      user: { select: { id: true, email: true, name: true, firstName: true, lastName: true } },
    },
  });
  const enabled = yield* callsLiveEnabled({ org: { id: organizationId }, user: member.user });

  if (!enabled) return yield* notAllowed("Your agent can't join calls yet.");
  if (!(yield* isPresentInCall({ callId: call.id, memberId }))) {
    return yield* notAllowed("Join the call to hand this to your agent.");
  }

  yield* requireCallItemDoIt({ callId: call.id, itemId: window.echoId, memberId });

  return {
    call: { id: call.id, roomName: call.roomName },
    task,
    name: userDisplayName(member.user),
  };
});

export interface ClaimCallDoItOptions {
  readonly window: ExecuteCallWindow;
  readonly memberId: string;
}

export const claimCallDoIt = Effect.fn("ai.executePost.claimCallDoIt")(function* ({
  window,
  memberId,
}: ClaimCallDoItOptions) {
  const won = yield* claimDoIt({ callId: window.callId, echoId: window.echoId, memberId });

  if (!won) return yield* notAllowed("Someone's agent is already on it.");
});

export const releaseCallDoIt = (window: ExecuteCallWindow) =>
  releaseDoIt({ callId: window.callId, echoId: window.echoId }).pipe(
    Effect.catchTag("RedisError", (error) =>
      Effect.logWarning("Could not hand back a Do it claim", {
        callId: window.callId,
        echoId: window.echoId,
        error,
      }),
    ),
  );

export interface ShareRunningDoItOptions {
  readonly call: { readonly id: string; readonly roomName: string };
  readonly doIt: CallDoItWire;
}

export const shareRunningDoIt = ({ call, doIt }: ShareRunningDoItOptions) =>
  appendDoIt({ callId: call.id, doIt }).pipe(
    Effect.zipRight(shareDoIt({ call, doIt })),
    Effect.catchTags({
      LiveKitError: (error) =>
        Effect.logWarning("Could not relay a running Do it", { callId: call.id, code: error.code }),
      RedisError: (error) =>
        Effect.logWarning("Could not store a running Do it", { callId: call.id, error }),
    }),
    Effect.withSpan("ai.executePost.shareRunningDoIt"),
  );
