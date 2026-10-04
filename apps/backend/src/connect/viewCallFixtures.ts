import type { CallStatus, Prisma } from "@reintersect/database/generatedClient";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION, type CallSummary } from "@reintersect/calls";
import { type ConnectCallMirrorPerson, PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import { Effect } from "effect";

export const VIEW_CALL_SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Launch moves to Thursday",
  overview: { text: "The team agreed to launch on Thursday.", cites: ["s0"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [],
};

export interface SeedViewCallOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly status: CallStatus;
  readonly createdAt: Date;
  readonly summarized?: boolean;
  readonly title?: string;
}

export const seedViewCall = ({
  teamId,
  postId,
  status,
  createdAt,
  summarized = false,
  title = "Pricing review",
}: SeedViewCallOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const id = createId();

    return db.call.create({
      data: {
        id,
        organizationId: REINTERSECT_ORG_ID,
        teamId,
        postId,
        createdById: BRUNO_MEMBER_ID,
        status,
        title,
        createdAt,
        startedAt: status === "scheduled" ? null : createdAt,
        endedAt: status === "ended" ? new Date(createdAt.getTime() + 42 * 60_000) : null,
        durationSeconds: status === "ended" ? 42 * 60 : null,
        scheduledFor: status === "scheduled" ? new Date(createdAt.getTime() + 60 * 60_000) : null,
        shareToken: `${id}-share`,
        roomName: `room-${id}`,
        ...(summarized && { processingStatus: "ready" as const, summary: VIEW_CALL_SUMMARY }),
      },
    });
  });

export interface SeedCallParticipantOptions {
  readonly callId: string;
  readonly kind: "member" | "guest" | "agent";
  readonly at: Date;
  readonly joined: boolean;
  readonly memberId?: string;
  readonly guestName?: string;
  readonly invited?: boolean;
}

export const seedCallParticipant = ({
  callId,
  kind,
  at,
  joined,
  memberId,
  guestName,
  invited = false,
}: SeedCallParticipantOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const id = createId();

    return db.callParticipant.create({
      data: {
        id,
        callId,
        kind,
        identity: `${kind}:${memberId ?? id}`,
        memberId,
        guestName,
        createdAt: at,
        firstJoinedAt: joined ? at : null,
        invitedAt: invited ? at : null,
        rsvp: invited ? "going" : null,
      },
    });
  });

export interface SeedViewMirrorOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly originPeerId: string;
  readonly originCallId: string;
  readonly status: CallStatus;
  readonly createdAt: Date;
  readonly people: ReadonlyArray<ConnectCallMirrorPerson>;
  readonly summarized?: boolean;
}

export const seedViewMirror = ({ people, summarized = false, ...mirror }: SeedViewMirrorOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectCallMirror.create({
      data: {
        id: createId(),
        organizationId: REINTERSECT_ORG_ID,
        originWorkspaceName: "Sandbox",
        title: "Partner sync",
        scheduledFor:
          mirror.status === "scheduled" ? new Date(mirror.createdAt.getTime() + 3_600_000) : null,
        people: [...people],
        ...mirror,
        ...(summarized && {
          processingStatus: "ready" as const,
          summary: VIEW_CALL_SUMMARY,
          startedAt: mirror.createdAt,
          endedAt: new Date(mirror.createdAt.getTime() + 1_800_000),
          durationSeconds: 1800,
        }),
      },
    }),
  );

export const mirrorPerson = (
  person: Pick<ConnectCallMirrorPerson, "key" | "kind" | "name"> & Partial<ConnectCallMirrorPerson>,
): ConnectCallMirrorPerson => ({
  identity: null,
  actorId: null,
  workspaceName: null,
  avatarUrl: null,
  present: false,
  joined: true,
  invited: false,
  rsvp: null,
  handle: null,
  ...person,
});

export interface SeedCallEventOptions {
  readonly postId: string;
  readonly kind: "callStarted" | "callEnded" | "callMoved";
  readonly createdAt: Date;
  readonly link: Pick<
    Prisma.TeamMessageBoardPostEventUncheckedCreateInput,
    "callId" | "callMirrorId" | "actorId" | "actorMemberId" | "callScheduledFor"
  >;
}

export const seedCallEvent = ({ postId, kind, createdAt, link }: SeedCallEventOptions) =>
  Effect.flatMap(PrismaService, (db) => {
    const id = createUlid(createdAt.getTime());

    return db.teamMessageBoardPostEvent.create({
      data: { id, kind, rootPostId: postId, sortPath: id, ...link },
    });
  });

export interface SeedExternalActorOptions {
  readonly sourcePeerId: string;
  readonly name: string;
  readonly workspaceName: string;
}

export const seedExternalActor = ({
  sourcePeerId,
  name,
  workspaceName,
}: SeedExternalActorOptions) =>
  Effect.flatMap(PrismaService, (db) =>
    db.actor.create({
      data: {
        id: createId(),
        kind: "external",
        displayName: name,
        sourcePeerId,
        externalUserId: `member-${createId()}`,
        externalWorkspaceName: workspaceName,
      },
    }),
  );
