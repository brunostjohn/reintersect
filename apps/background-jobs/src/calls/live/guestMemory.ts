import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { EchoGateReads } from "./echoReads";
import type { ListenerCall, OnGuestJoinedOptions } from "./types";
import {
  AgentMemory,
  memorySourceLabel,
  normalizeEntityName,
  normalizeMemoryText,
} from "@reintersect/agent-memory";
import { CallSummarySchema, callSummaryHandleSide } from "@reintersect/calls";
import { AGENT_MEMORY_CURRENT_WHERE, PrismaService } from "@reintersect/database";
import { getCallRecapPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, Option, pipe, Schema } from "effect";
import { echoIdFor, guestCallCopy } from "./echoCopy";
import { liveReadableScopes } from "./memoryReach";

const GUEST_ECHO_SOURCE = "echo";

const WHITESPACE = /\s+/u;

export interface GuestMemoryOptions extends OnGuestJoinedOptions {
  readonly reads: Pick<EchoGateReads, "memoryReach" | "newestProvenance">;
}

const firstName = (name: string) =>
  pipe(
    name.trim().split(WHITESPACE),
    Array.head,
    Option.getOrElse(() => name.trim()),
  );

interface EarlierCallOptions {
  readonly call: ListenerCall;
  readonly email: string;
}

const earlierCallWith = Effect.fn("calls.live.guestMemory.earlierCall")(function* ({
  call,
  email,
}: EarlierCallOptions) {
  const db = yield* PrismaService;

  const matchesEmail = { equals: email.trim(), mode: "insensitive" as const };
  const found = yield* db.call.findFirst({
    where: {
      teamId: call.teamId,
      id: { not: call.callId },
      status: "ended",
      processingStatus: "ready",
      OR: [
        { participants: { some: { guestEmail: matchesEmail } } },
        { invites: { some: { email: matchesEmail } } },
      ],
    },
    orderBy: [{ endedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    select: {
      id: true,
      title: true,
      postId: true,
      summary: true,
      startedAt: true,
      createdAt: true,
      timeZone: true,
      createdBy: { select: { timeZone: true } },
      post: { select: { aiGeneratedTitle: true, team: { select: { slug: true } } } },
    },
  });

  if (found === null) return Option.none();

  const { postId, post } = found;

  if (postId === null || post === null) return Option.none();

  const summary = yield* Schema.decodeUnknown(CallSummarySchema)(found.summary).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ParseError", () =>
      Effect.logWarning("Skipped an earlier call whose summary could not be read", {
        callId: found.id,
      }).pipe(Effect.as(Option.none())),
    ),
  );

  return Option.map(summary, (ready) => ({ ...found, postId, post, summary: ready }));
});

type EarlierCall = Option.Option.Value<Effect.Effect.Success<ReturnType<typeof earlierCallWith>>>;

interface KeptCommitmentsOptions {
  readonly organizationId: string;
  readonly callId: string;
}

const keptCommitmentTexts = Effect.fn("calls.live.guestMemory.keptCommitments")(function* ({
  organizationId,
  callId,
}: KeptCommitmentsOptions) {
  const db = yield* PrismaService;

  const kept = yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      organizationId,
      kind: "commitment",
      keptAt: { not: null },
      provenance: { some: { sourceKind: "call", callId } },
    },
    select: { text: true },
  });

  return Array.map(kept, ({ text }) => text);
});

const isKept = (itemText: string, keptTexts: ReadonlyArray<string>) => {
  const said = normalizeMemoryText(itemText);

  return Array.some(keptTexts, (kept) => kept === said || kept.endsWith(`: ${said}`));
};

interface EarlierCallEchoOptions {
  readonly callId: string;
  readonly earlier: EarlierCall;
  readonly keptTexts: ReadonlyArray<string>;
  readonly name: string;
  readonly participantId: string;
}

const earlierCallEcho = ({
  callId,
  earlier,
  keptTexts,
  name,
  participantId,
}: EarlierCallEchoOptions) => {
  const startedAt = earlier.startedAt ?? earlier.createdAt;
  const teamSlug = earlier.post.team.slug;
  const step = Array.findFirst(
    earlier.summary.nextSteps,
    ({ owner, text }) => callSummaryHandleSide(owner) === "us" && !isKept(text, keptTexts),
  );

  return {
    id: echoIdFor({ callId, kind: "guest", sourceId: participantId }),
    kind: "guest",
    text: guestCallCopy({
      name: firstName(name),
      headline: earlier.summary.headline,
      startedAt,
      timeZone: earlier.timeZone ?? earlier.createdBy.timeZone ?? undefined,
    }),
    quote: Option.getOrNull(Option.map(step, ({ text }) => text)),
    permalink: getCallRecapPermalink({
      origin: appUrl,
      callId: earlier.id,
      postId: earlier.postId,
      source: GUEST_ECHO_SOURCE,
      teamSlug,
    }),
    observedAt: startedAt,
    sourceLabel: memorySourceLabel({
      sourceKind: "call",
      codingSession: null,
      conversation: null,
      post: null,
      reply: null,
      call: {
        id: earlier.id,
        title: earlier.title,
        post: {
          id: earlier.postId,
          aiGeneratedTitle: earlier.post.aiGeneratedTitle,
          team: { slug: teamSlug },
        },
      },
    }),
    memberId: null,
    action: null,
    atMs: null,
  } satisfies CallEchoWire;
};

const isGuestNamed = (personName: string, guestName: string) => {
  const person = normalizeEntityName(personName);
  const guest = normalizeEntityName(guestName);

  return guest.length > 0 && (person === guest || person.startsWith(`${guest} `));
};

const personFactEcho = Effect.fn("calls.live.guestMemory.personFact")(function* ({
  call,
  name,
  participantId,
  reads,
}: GuestMemoryOptions) {
  const agentMemory = yield* AgentMemory;

  const reach = yield* reads.memoryReach(call.teamId);
  const people = yield* agentMemory.entities.findPeople({
    scopes: liveReadableScopes(call, reach),
    subject: {
      memberId: call.createdByMemberId,
      orgId: call.organizationId,
      userId: call.createdByUserId,
    },
    topic: name,
  });
  const fact = Array.findFirst(people, (person) =>
    !person.member && isGuestNamed(person.name, name) ? Array.head(person.facts) : Option.none(),
  );

  if (Option.isNone(fact)) return Option.none<CallEchoWire>();

  const citation = yield* reads.newestProvenance({ memoryId: fact.value.id, teamId: call.teamId });

  return Option.map(
    citation,
    (cited): CallEchoWire => ({
      id: echoIdFor({ callId: call.callId, kind: "guest", sourceId: participantId }),
      kind: "guest",
      text: fact.value.text,
      quote: cited.quote,
      permalink: cited.permalink,
      observedAt: cited.observedAt,
      sourceLabel: cited.sourceLabel,
      memberId: null,
      action: null,
      atMs: null,
    }),
  );
});

export const guestMemoryEcho = Effect.fn("calls.live.guestMemory")(function* (
  options: GuestMemoryOptions,
) {
  const { call, email, name, participantId, verified } = options;

  if (!verified) return Option.none<CallEchoWire>();

  const earlier = yield* Option.match(Option.fromNullable(email), {
    onNone: () => Effect.succeedNone,
    onSome: (address) => earlierCallWith({ call, email: address }),
  });

  return yield* Option.match(earlier, {
    onNone: () => personFactEcho(options),
    onSome: (found) =>
      keptCommitmentTexts({ organizationId: call.organizationId, callId: found.id }).pipe(
        Effect.map((keptTexts) =>
          Option.some(
            earlierCallEcho({
              callId: call.callId,
              earlier: found,
              keptTexts,
              name,
              participantId,
            }),
          ),
        ),
      ),
  });
});
