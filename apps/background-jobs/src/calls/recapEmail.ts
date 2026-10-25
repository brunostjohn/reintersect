import type { CallDebriefTarget, CallSummarySpineSection } from "@reintersect/calls";
import type { Prisma } from "@reintersect/database";
import type { CallRecapSection } from "@reintersect/emails";
import {
  CallSummarySchema,
  callDebriefRef,
  callSummaryHandleSide,
  callSummaryOwnerName,
  callSummarySpine,
  resolveSummaryHandles,
  summaryCitedSeqs,
  summaryProbableRefs,
  voiceDisplayNumbers,
} from "@reintersect/calls";
import { m } from "@reintersect/copy/messages";
import { PrismaService } from "@reintersect/database";
import { displayNameForParticipant, isDmCall, issueRecapToken } from "@reintersect/effect/calls";
import { getPublicCallRecapPermalink } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import { createCallRecapEmail, type EmailCallNoun } from "@reintersect/emails";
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
          memberId: true,
          personId: true,
          deviceParticipantId: true,
          voiceIndex: true,
          voiceResolution: true,
          firstJoinedAt: true,
          createdAt: true,
          member: { select: { user: { select: { name: true, firstName: true, lastName: true } } } },
          person: { select: { name: true, memberId: true } },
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

interface RecapSpeakersOptions {
  readonly call: LoadedRecapInvite["call"];
  readonly citedSeqs: ReadonlyArray<number>;
}

const recapSpeakers = Effect.fn("calls.recapEmail.speakers")(function* ({
  call,
  citedSeqs,
}: RecapSpeakersOptions) {
  const db = yield* PrismaService;

  const where = { callId: call.id, transcriptVersion: call.transcriptVersion };
  const [speakers, cited] = yield* Effect.all([
    db.callTranscriptSegment.findMany({
      where,
      distinct: ["participantId"],
      select: { participantId: true },
    }),
    db.callTranscriptSegment.findMany({
      where: { ...where, seq: { in: [...citedSeqs] } },
      select: { seq: true, participantId: true },
    }),
  ]);

  return { speakerIds: new Set(Array.map(speakers, ({ participantId }) => participantId)), cited };
});

interface EmailSectionOptions {
  readonly section: CallSummarySpineSection;
  readonly nameOf: (handle: string | null, target: CallDebriefTarget) => string | null;
  readonly recipientHandles: readonly string[];
  readonly probableRefs: ReadonlySet<string>;
}

const emailSection = ({
  section,
  nameOf,
  recipientHandles,
  probableRefs,
}: EmailSectionOptions): CallRecapSection => {
  if (section.kind === "nextSteps") {
    return {
      kind: "nextSteps",
      steps: Array.map(section.entries, ({ nextStep: { owner, text, due }, target }) => ({
        text,
        owner: nameOf(owner, target),
        due: due === null ? null : DUE_FORMAT.format(Date.parse(`${due}T00:00:00Z`)),
        mine:
          owner !== null &&
          recipientHandles.includes(owner) &&
          !probableRefs.has(callDebriefRef(target)),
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
      lines: Array.map(section.entries, ({ item, target }) => ({
        text: item.text,
        label: null,
        by: nameOf(item.by, target),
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
  const { speakerIds, cited } = yield* recapSpeakers({
    call,
    citedSeqs: summaryCitedSeqs(summary),
  });
  const handles = resolveSummaryHandles({
    participants: Array.map(call.participants, (participant) => ({
      ...participant,
      personMemberId: participant.person?.memberId ?? null,
    })),
    speakerIds,
    stored: summary.handles,
  });
  const probableRefs = new Set(
    summaryProbableRefs({ summary, handles, participants: call.participants, segments: cited }),
  );
  const voiceNumbers = voiceDisplayNumbers(call.participants);
  const ownerNames = new Map(
    Array.filterMap(call.participants, (participant) =>
      Option.map(Option.fromNullable(handles.get(participant.id)), (handle) => [
        handle,
        displayNameForParticipant({
          ...participant,
          voiceNumber: voiceNumbers.get(participant.id) ?? null,
        }),
      ]),
    ),
  );
  const recipientHandles = pipe(
    call.participants,
    Array.filter(({ inviteId }) => inviteId === invite.id),
    Array.filterMap(({ id }) => Option.fromNullable(handles.get(id))),
  );
  const callTitle = call.title?.trim() || undefined;
  const noun: EmailCallNoun = isDmCall(call) ? "call" : "meeting";
  const token = yield* issueRecapToken({ inviteId: invite.id, nowMs });
  const sender = yield* emailSender(call.createdBy);
  const workspace = yield* emailWorkspace({ id: call.organizationId, ...call.organization });

  const email = {
    from: CALL_EMAIL_SENDER,
    to: invite.email,
    subject: callTitle
      ? `Your recap from ${callTitle}`
      : `Your recap from your ${noun} with ${workspace.name}`,
    react: createCallRecapEmail({
      url: getPublicCallRecapPermalink({ origin: shareUrl, token }),
      assetOrigin: shareUrl,
      sender,
      callTitle,
      workspace,
      noun,
      headline: summary.headline,
      overview: summary.overview.text,
      counterpart: summary.counterpart?.name ?? null,
      sections: Array.map(callSummarySpine(summary), (section) =>
        emailSection({
          section,
          nameOf: (handle, target) =>
            Option.getOrNull(
              callSummaryOwnerName({
                owner: handle,
                nameOf: (known) =>
                  Option.map(Option.fromNullable(ownerNames.get(known)), (name) =>
                    probableRefs.has(callDebriefRef(target))
                      ? m.calls_recap_owner_probably({ name })
                      : name,
                  ),
                reintersect: m.common_labels_reintersect(),
              }),
            ),
          recipientHandles,
          probableRefs,
        }),
      ),
    }),
  };

  return { email, token };
});
