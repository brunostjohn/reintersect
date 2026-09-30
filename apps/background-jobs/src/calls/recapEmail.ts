import type { CallSummarySpineSection } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import type { CallRecapSection } from "@reintersect/emails";
import { CallSummarySchema, callSummaryHandleSide, callSummarySpine } from "@reintersect/calls";
import { PrismaService } from "@reintersect/database";
import {
  displayNameForParticipant,
  issueRecapToken,
  summaryHandlesByParticipant,
} from "@reintersect/effect/calls";
import { getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { createCallRecapEmail } from "@reintersect/emails";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { CALL_EMAIL_SENDER } from "#calls/display";
import { emailSender, emailWorkspace } from "#lib/email";

export const CALL_RECAP_INVITE_INCLUDE = {
  call: {
    include: {
      organization: { select: { name: true, logo: true, imageTransformedAt: true } },
      createdBy: {
        select: {
          id: true,
          user: {
            select: {
              name: true,
              firstName: true,
              lastName: true,
              image: true,
              imageTransformedAt: true,
            },
          },
        },
      },
      participants: {
        select: {
          id: true,
          kind: true,
          guestName: true,
          inviteId: true,
          firstJoinedAt: true,
          createdAt: true,
          member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
        },
      },
    },
  },
} satisfies Prisma.CallInviteInclude;

export type LoadedRecapInvite = Prisma.CallInviteGetPayload<{
  include: typeof CALL_RECAP_INVITE_INCLUDE;
}>;

const DUE_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const speakerIds = Effect.fn("calls.recapEmail.speakers")(function* (
  call: LoadedRecapInvite["call"],
) {
  const db = yield* PrismaService;

  const speakers = yield* db.callTranscriptSegment.findMany({
    where: { callId: call.id, transcriptVersion: call.transcriptVersion },
    distinct: ["participantId"],
    select: { participantId: true },
  });

  return new Set(Array.map(speakers, ({ participantId }) => participantId));
});

interface EmailSectionOptions {
  readonly section: CallSummarySpineSection;
  readonly nameOf: (handle: string | null) => string | null;
  readonly recipientHandles: readonly string[];
}

const emailSection = ({
  section,
  nameOf,
  recipientHandles,
}: EmailSectionOptions): CallRecapSection => {
  if (section.kind === "nextSteps") {
    return {
      kind: "nextSteps",
      steps: Array.map(section.entries, ({ nextStep: { owner, text, due } }) => ({
        text,
        owner: nameOf(owner),
        due: due === null ? null : DUE_FORMAT.format(Date.parse(`${due}T00:00:00Z`)),
        mine: owner !== null && recipientHandles.includes(owner),
        side: callSummaryHandleSide(owner),
      })),
    };
  }

  if (section.kind === "offer") {
    return {
      kind: "offer",
      lines: Array.map(section.entries, ({ item }) => ({
        text: item.value,
        label: item.label,
        by: null,
      })),
    };
  }

  if (section.kind === "quotes") {
    return {
      kind: "quotes",
      lines: Array.map(section.entries, ({ item }) => ({
        text: item.text,
        label: null,
        by: nameOf(item.by),
      })),
    };
  }

  return {
    kind: section.kind,
    lines: Array.map(section.entries, ({ item }: { readonly item: { readonly text: string } }) => ({
      text: item.text,
      label: null,
      by: null,
    })),
  };
};

export interface PrepareCallRecapEmailOptions {
  readonly invite: LoadedRecapInvite;
  readonly nowMs: number;
}

export const prepareCallRecapEmail = Effect.fn("calls.prepareRecapEmail")(function* ({
  invite,
  nowMs,
}: PrepareCallRecapEmailOptions) {
  const { call } = invite;
  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(call.summary);
  const speakers = yield* speakerIds(call);
  const handles = summaryHandlesByParticipant({
    participants: call.participants,
    speakerIds: speakers,
  });
  const ownerNames = new Map(
    Array.filterMap(call.participants, (participant) =>
      Option.map(Option.fromNullable(handles.get(participant.id)), (handle) => [
        handle,
        displayNameForParticipant(participant),
      ]),
    ),
  );
  const recipientHandles = pipe(
    call.participants,
    Array.filter(({ inviteId }) => inviteId === invite.id),
    Array.filterMap(({ id }) => Option.fromNullable(handles.get(id))),
  );
  const callTitle = call.title?.trim() || undefined;
  const token = yield* issueRecapToken({ inviteId: invite.id, nowMs });
  const sender = yield* emailSender(call.createdBy);
  const workspace = yield* emailWorkspace({ id: call.organizationId, ...call.organization });

  const email = {
    from: CALL_EMAIL_SENDER,
    to: invite.email,
    subject: callTitle
      ? `Your recap from ${callTitle}`
      : `Your recap from your call with ${workspace.name}`,
    react: createCallRecapEmail({
      url: getPublicCallRecapPermalink({ origin: shareUrl, token }),
      assetOrigin: shareUrl,
      sender,
      callTitle,
      workspace,
      headline: summary.headline,
      overview: summary.overview.text,
      counterpart: summary.counterpart?.name ?? null,
      sections: Array.map(callSummarySpine(summary), (section) =>
        emailSection({
          section,
          nameOf: (handle) => (handle === null ? null : (ownerNames.get(handle) ?? null)),
          recipientHandles,
        }),
      ),
    }),
  };

  return { email, token };
});
