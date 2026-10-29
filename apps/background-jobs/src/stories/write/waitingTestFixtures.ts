import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  conversationSourceKey,
  STORY_UNGATED_KEY,
  type StoryGate,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { Effect } from "effect";

export const WAITING_SEED_AT = new Date("2026-10-20T09:00:00.000Z");

export interface WaitingCardSeed {
  readonly storyId: string;
  readonly gate: StoryGate | null;
  readonly state?: "active" | "removed";
}

export const seedWaitingCard = Effect.fn("test.waitingPeople.seedCard")(function* ({
  storyId,
  gate,
  state = "active",
}: WaitingCardSeed) {
  const db = yield* PrismaService;

  const postId = createId();

  yield* db.teamMessageBoardPost.create({
    data: {
      id: postId,
      teamId: BRUNO_TEAM_ID,
      authorId: BRUNO_MEMBER_ID,
      title: textDocument("Vendor contract"),
      content: textDocument("Vendor contract: where it stands."),
      createdAt: WAITING_SEED_AT,
    },
  });
  yield* db.conversationCard.create({
    data: { id: postId, teamId: BRUNO_TEAM_ID, titleText: "Vendor contract", phase: "waiting" },
  });
  yield* db.conversationMember.create({
    data: { teamId: BRUNO_TEAM_ID, postId, memberId: FABIA_MEMBER_ID, waitingOn: true },
  });
  yield* db.storySource.create({
    data: {
      storyId,
      organizationId: REINTERSECT_ORG_ID,
      kind: "conversation",
      sourceKey: conversationSourceKey(postId),
      postId,
      ...(gate === null
        ? { gateKey: STORY_UNGATED_KEY }
        : { gateKind: "circle" as const, gateKey: gate }),
      assignedBy: "machine",
      assignedRule: "cluster",
      state,
      occurredAt: WAITING_SEED_AT,
      lastActivityAt: WAITING_SEED_AT,
    },
  });

  return postId;
});

export interface OutsidePersonSeed {
  readonly name: string;
  readonly kind?: "external" | "member";
  readonly memberId?: string;
}

export const seedOutsidePerson = ({ name, kind = "external", memberId }: OutsidePersonSeed) =>
  Effect.flatMap(PrismaService, (db) =>
    db.person.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        kind,
        memberId,
        name,
        normalizedName: name.toLowerCase(),
      },
      select: { id: true },
    }),
  ).pipe(Effect.map(({ id }) => id));

export interface OutsideWaitSeed {
  readonly postId: string;
  readonly personId: string;
  readonly minute: number;
  readonly probable?: boolean;
  readonly resolved?: boolean;
}

export const seedOutsideWait = ({
  postId,
  personId,
  minute,
  probable = false,
  resolved = false,
}: OutsideWaitSeed) =>
  Effect.flatMap(PrismaService, (db) =>
    db.conversationExternalWait.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        teamId: BRUNO_TEAM_ID,
        postId,
        personId,
        since: new Date(WAITING_SEED_AT.getTime() + minute * 60_000),
        why: "Send the signed contract",
        source: "call",
        sourceRef: `call:${createId()}`,
        probable,
        resolvedAt: resolved ? WAITING_SEED_AT : null,
      },
    }),
  );
