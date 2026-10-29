import type { HomeBriefSentence } from "@reintersect/effect/schema";
import type { HomeBriefModelOutput } from "#home/briefPrompt";
import type { BriefEvent } from "#home/types";
import { PrismaService } from "@reintersect/database";
import { HOME_BRIEF_MAX_SENTENCES, homeBriefSourcesOf } from "@reintersect/effect/schema";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { Array, Clock, Effect, HashMap, Option, pipe } from "effect";
import { loadHomeBriefContext } from "#home/briefContext";
import { loadHomeBriefEvents } from "#home/briefEvents";
import { HomeBriefModel } from "#home/briefModel";
import { HOME_BRIEF_PROMPT_VERSION, homeBriefEventHandles } from "#home/briefPrompt";
import { briefCitationOf, isHomeBriefEvent } from "#home/briefStories";
import { templateBriefSentences } from "#home/briefTemplates";

export interface GenerateHomeBriefOptions {
  readonly memberId: string;
  readonly windowEndedAt: number;
}

interface WrittenBrief {
  readonly sentences: ReadonlyArray<HomeBriefSentence>;
  readonly model: string | null;
  readonly fallback: boolean;
  readonly costUsd: number | null;
}

const EMPTY_BRIEF: WrittenBrief = { sentences: [], model: null, fallback: false, costUsd: null };

const sameSubjectKind = (cited: ReadonlyArray<BriefEvent>) =>
  Option.match(Array.head(cited), {
    onNone: () => cited,
    onSome: (first) => {
      const { kind } = briefCitationOf(first);

      return Array.filter(cited, (event) => briefCitationOf(event).kind === kind);
    },
  });

export const citedSentences = (output: HomeBriefModelOutput, events: ReadonlyArray<BriefEvent>) => {
  const byHandle = HashMap.fromIterable(homeBriefEventHandles(events));

  return pipe(
    Array.take(output.sentences, HOME_BRIEF_MAX_SENTENCES),
    Array.filterMap((sentence, index) =>
      Option.map(
        Option.liftPredicate(
          sameSubjectKind(
            Array.filterMap(sentence.eventIds, (handle) => HashMap.get(byHandle, handle)),
          ),
          Array.isNonEmptyReadonlyArray,
        ),
        (cited): HomeBriefSentence => ({
          id: `${cited[0].id}-${index}`,
          section: sentence.section,
          text: sentence.text,
          sure: sentence.sure,
          citations: Array.map(cited, briefCitationOf),
          ...homeBriefSourcesOf(cited),
        }),
      ),
    ),
  );
};

const templateBrief = (events: ReadonlyArray<BriefEvent>): WrittenBrief => ({
  ...EMPTY_BRIEF,
  sentences: templateBriefSentences(events),
  fallback: true,
});

const loadPendingBrief = Effect.fn("home.brief.loadPending")(function* ({
  memberId,
  windowEndedAt,
}: GenerateHomeBriefOptions) {
  const db = yield* PrismaService;

  const brief = yield* db.memberBrief.findUnique({
    where: { memberId_windowEndedAt: { memberId, windowEndedAt: new Date(windowEndedAt) } },
    select: {
      id: true,
      status: true,
      windowStartedAt: true,
      windowEndedAt: true,
      member: { select: { organizationId: true, userId: true, deactivated: true } },
    },
  });

  return Option.filter(
    Option.fromNullable(brief),
    ({ status, member }) => status === "pending" && !member.deactivated,
  );
});

const briefEnabled = Effect.fn("home.brief.enabled")(function* (organizationId: string) {
  const flag = yield* Effect.serviceOption(CircleChatFlag);

  return yield* Option.match(flag, {
    onNone: () => Effect.succeed(false),
    onSome: ({ isEnabled }) => isEnabled(organizationId),
  });
});

interface SaveBriefOptions {
  readonly briefId: string;
  readonly written: WrittenBrief;
  readonly startedAt: number;
}

const saveBrief = Effect.fn("home.brief.save")(function* ({
  briefId,
  written,
  startedAt,
}: SaveBriefOptions) {
  const db = yield* PrismaService;

  const finishedAt = yield* Clock.currentTimeMillis;

  yield* db.memberBrief.updateMany({
    where: { id: briefId, status: "pending" },
    data: {
      status: "ready",
      sentences: [...written.sentences],
      model: written.model,
      promptVersion: written.model === null ? null : HOME_BRIEF_PROMPT_VERSION,
      fallback: written.fallback,
      costUsd: written.costUsd,
      latencyMs: finishedAt - startedAt,
    },
  });
});

export const generateHomeBrief = Effect.fn("home.brief.generate")(function* (
  options: GenerateHomeBriefOptions,
) {
  const writer = yield* HomeBriefModel;

  const startedAt = yield* Clock.currentTimeMillis;
  const brief = yield* loadPendingBrief(options);
  if (Option.isNone(brief)) return;

  const { id, windowStartedAt, windowEndedAt, member } = brief.value;
  const enabled = yield* briefEnabled(member.organizationId);
  if (!enabled) return;

  const events = yield* loadHomeBriefEvents({
    reader: { userId: member.userId, memberId: options.memberId, orgId: member.organizationId },
    startedAt: windowStartedAt,
    endedAt: windowEndedAt,
  });
  const homeEvents = Array.filter(events, isHomeBriefEvent);
  const context = yield* loadHomeBriefContext({
    memberId: options.memberId,
    events: homeEvents,
    endedAt: windowEndedAt,
  });
  const written = Array.isEmptyReadonlyArray(events)
    ? EMPTY_BRIEF
    : yield* writer
        .write({
          memberId: options.memberId,
          organizationId: member.organizationId,
          briefId: id,
          events,
          context,
        })
        .pipe(
          Effect.map(({ output, costUsd }): WrittenBrief => {
            const sentences = citedSentences(output, events);

            return Array.isEmptyReadonlyArray(sentences)
              ? templateBrief(events)
              : {
                  sentences,
                  model: writer.model,
                  fallback: false,
                  costUsd: Option.getOrNull(costUsd),
                };
          }),
          Effect.catchTag("HomeBriefModelError", () => Effect.succeed(templateBrief(events))),
        );

  yield* saveBrief({ briefId: id, written, startedAt });
  yield* Effect.annotateCurrentSpan({
    "home_brief.event_count": events.length,
    "home_brief.story_event_count": events.length - homeEvents.length,
    "home_brief.sentence_count": written.sentences.length,
    "home_brief.context_count": context.length,
    "home_brief.unsure_count": Array.filter(written.sentences, ({ sure }) => !sure).length,
    "home_brief.fallback": written.fallback,
  });
});

export const settleBriefWithTemplates = Effect.fn("home.brief.settleWithTemplates")(function* (
  options: GenerateHomeBriefOptions,
) {
  const startedAt = yield* Clock.currentTimeMillis;
  const brief = yield* loadPendingBrief(options);
  if (Option.isNone(brief)) return;

  const { id, windowStartedAt, windowEndedAt, member } = brief.value;
  const events = yield* loadHomeBriefEvents({
    reader: { userId: member.userId, memberId: options.memberId, orgId: member.organizationId },
    startedAt: windowStartedAt,
    endedAt: windowEndedAt,
  });

  yield* saveBrief({ briefId: id, written: templateBrief(events), startedAt });
});
