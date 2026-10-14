import type { ShareViewerCall } from "#schema/shareViewer";
import { PrismaService } from "@reintersect/database";
import { hashSecret, resolvePublicRecapEventsCall } from "@reintersect/effect/calls";
import {
  callCardPath,
  callRecapPath,
  getOpenInWorkspacePermalink,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Match, Option } from "effect";

const NOT_A_MEMBER: ShareViewerCall = { member: false };

export type ShareViewerSurface = "recap" | "rsvp";

export interface ShareViewerIdentity {
  readonly userId: string;
  readonly workspaceId: Option.Option<string>;
}

interface InAppPathOptions {
  readonly surface: ShareViewerSurface;
  readonly callId: string;
  readonly postId: string;
  readonly teamSlug: string;
}

const inAppPath = ({ surface, ...call }: InAppPathOptions) =>
  Match.value(surface).pipe(
    Match.when("recap", () => callRecapPath({ ...call, source: "share" })),
    Match.when("rsvp", () => callCardPath(call)),
    Match.exhaustive,
  );

interface ReadViewerCallOptions extends ShareViewerIdentity {
  readonly callId: string;
  readonly surface: ShareViewerSurface;
}

const readViewerCall = Effect.fn("calls.viewerCall.read")(function* ({
  callId,
  userId,
  workspaceId,
  surface,
}: ReadViewerCallOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  yield* Effect.annotateCurrentSpan({ "call.id": callId, "share.surface": surface });

  const call = Option.fromNullable(
    yield* db.call.findUnique({
      where: { id: callId },
      select: {
        organizationId: true,
        teamId: true,
        postId: true,
        team: { select: { slug: true, name: true, emoji: true } },
        organization: { select: { name: true } },
      },
    }),
  );

  if (Option.isNone(call)) return NOT_A_MEMBER;

  const { organizationId, teamId, postId, team, organization } = call.value;

  if (teamId === null || postId === null || team === null) return NOT_A_MEMBER;

  const membership = Option.fromNullable(
    yield* db.teamMember.findFirst({
      where: {
        teamId,
        disabled: false,
        member: { userId, organizationId, deactivated: false },
      },
      select: { memberId: true },
    }),
  );

  if (Option.isNone(membership)) return NOT_A_MEMBER;

  const otherWorkspace = !Option.contains(workspaceId, organizationId);
  const path = inAppPath({ surface, callId, postId, teamSlug: team.slug });

  yield* analytics
    .forSubject({
      memberId: membership.value.memberId,
      userId,
      orgId: organizationId,
      circleId: teamId,
    })
    .capture("call_share_banner_shown", {
      call_id: callId,
      banner_surface: surface,
      other_workspace: otherWorkspace,
    });

  return {
    member: true,
    url: otherWorkspace
      ? getOpenInWorkspacePermalink({ origin: appUrl, workspaceId: organizationId, path })
      : new URL(path, appUrl).toString(),
    circle: { name: team.name, emoji: team.emoji },
    workspace: otherWorkspace ? { name: organization.name } : null,
  } satisfies ShareViewerCall;
});

export interface ReadRecapViewerOptions extends ShareViewerIdentity {
  readonly token: string;
  readonly nowMs: number;
}

export const readRecapViewer = Effect.fn("calls.viewerCall.recap")(function* ({
  token,
  nowMs,
  ...viewer
}: ReadRecapViewerOptions) {
  const callId = yield* resolvePublicRecapEventsCall({ token, nowMs }).pipe(
    Effect.map(Option.some),
    Effect.catchTag("CallRecapUnavailableError", () => Effect.succeed(Option.none<string>())),
  );

  return yield* Option.match(callId, {
    onNone: () => Effect.succeed(NOT_A_MEMBER),
    onSome: (id) => readViewerCall({ ...viewer, callId: id, surface: "recap" }),
  });
});

export interface ReadRsvpViewerOptions extends ShareViewerIdentity {
  readonly token: string;
}

export const readRsvpViewer = Effect.fn("calls.viewerCall.rsvp")(function* ({
  token,
  ...viewer
}: ReadRsvpViewerOptions) {
  const db = yield* PrismaService;

  const invite = Option.fromNullable(
    yield* db.callInvite.findUnique({
      where: { tokenHash: hashSecret(token) },
      select: { callId: true },
    }),
  );

  return yield* Option.match(invite, {
    onNone: () => Effect.succeed(NOT_A_MEMBER),
    onSome: ({ callId }) => readViewerCall({ ...viewer, callId, surface: "rsvp" }),
  });
});
