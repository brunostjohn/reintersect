import type {
  DetectionAct,
  DetectionSignals,
  DetectionSubject,
  GatherSignalsOptions,
  PersonLead,
  ProactiveScene,
  SearchEvidence,
} from "./types.ts";
import { Array, Clock, Effect, HashSet, Option, pipe } from "effect";
import { NO_SEARCH_EVIDENCE, searchSignals } from "./signalSearch.ts";
import { loadFollowUp, loadSubject } from "./signalSources.ts";
import { loadStuckEvidence } from "./stuck.ts";
import { SceneCandidate, type StuckEvidence } from "./types.ts";
import { eligibleLeads, searchLeads, stuckLeads } from "./whoKnows.ts";

export const TRIAGE_STRENGTH = 1;

export const STUCK_STRENGTH = 0.8;

export const ACT_SCENES: Readonly<Record<DetectionAct, ReadonlyArray<ProactiveScene>>> = {
  ask: ["reopens", "call_recall", "follow_up"],
  revisit: ["reopens", "call_recall", "follow_up"],
  incident: ["triage", "who_knows", "call_recall", "follow_up"],
  stuck: ["stuck", "follow_up"],
  unanswered: ["who_knows", "call_recall", "follow_up"],
  follow_up: ["follow_up"],
};

const SEARCH_ACTS = HashSet.fromIterable<DetectionAct>([
  "ask",
  "revisit",
  "incident",
  "unanswered",
]);

const strongest = (leads: Array.NonEmptyReadonlyArray<PersonLead>) =>
  Array.reduce(leads, 0, (best, { score }) => Math.max(best, score));

const reopensScene = (subject: DetectionSubject, { decisions }: SearchEvidence) =>
  Option.flatMap(subject.anchor, (message) =>
    Array.match(
      Array.filter(
        decisions,
        ({ decidedAtMs }) => decidedAtMs < Date.parse(message.message.createdAt),
      ),
      {
        onEmpty: () => Option.none<SceneCandidate>(),
        onNonEmpty: (earlier) =>
          Option.some(
            SceneCandidate.reopens({
              strength: Array.headNonEmpty(earlier).score,
              message,
              decisions: earlier,
            }),
          ),
      },
    ),
  );

const callRecallScene = ({ calls }: SearchEvidence) =>
  Option.map(Array.head(calls), (segment) =>
    SceneCandidate.call_recall({ strength: segment.score, segment }),
  );

const whoKnowsScene = (leads: ReadonlyArray<PersonLead>) =>
  Array.match(leads, {
    onEmpty: () => Option.none<SceneCandidate>(),
    onNonEmpty: (found) =>
      Option.some(SceneCandidate.who_knows({ strength: strongest(found), leads: found })),
  });

const triageScene = (act: DetectionAct, subject: DetectionSubject) =>
  Option.map(
    Option.filter(subject.anchor, () => act === "incident"),
    ({ message, member }) =>
      SceneCandidate.triage({
        strength: TRIAGE_STRENGTH,
        messageId: message.id,
        authorMemberId: Option.map(member, ({ memberId }) => memberId),
      }),
  );

const askerOf = (subject: DetectionSubject) =>
  Option.flatMap(subject.anchor, ({ member }) => Option.map(member, ({ memberId }) => memberId));

export const gatherSignals = Effect.fn("circleChat.proactive.signals")(function* ({
  scope,
  postId,
  anchorMessageId,
  act,
  audienceCircleIds,
}: GatherSignalsOptions) {
  const nowMs = yield* Clock.currentTimeMillis;

  const loaded = yield* loadSubject({ scope, postId, anchorMessageId });
  const asked = Option.filter(
    loaded,
    ({ openQuestionIds }) =>
      act !== "unanswered" ||
      Option.exists(anchorMessageId, (id) => Array.contains(openQuestionIds, id)),
  );

  if (Option.isNone(asked)) return Option.none<DetectionSignals>();

  const { subject } = asked.value;
  const wanted = HashSet.fromIterable(ACT_SCENES[act]);
  const searched = Effect.if(HashSet.has(SEARCH_ACTS, act) && subject.queryText !== "", {
    onTrue: () =>
      searchSignals({ scope, postId, audienceCircleIds, query: subject.queryText, nowMs }),
    onFalse: () => Effect.succeed(NO_SEARCH_EVIDENCE),
  });
  const followUp = Effect.if(HashSet.has(wanted, "follow_up"), {
    onTrue: () => loadFollowUp({ scope, postId, nowMs }),
    onFalse: () => Effect.succeed(Option.none<SceneCandidate>()),
  });
  const stuckLookup = Effect.if(HashSet.has(wanted, "stuck"), {
    onTrue: () => loadStuckEvidence({ card: subject.card, nowMs }),
    onFalse: () => Effect.succeed(Option.none<StuckEvidence>()),
  });
  const [search, note, stuck] = yield* Effect.all([searched, followUp, stuckLookup], {
    concurrency: 3,
  });
  const leads = yield* eligibleLeads({
    scope,
    postId,
    askerId: askerOf(subject),
    leads: [...searchLeads(search), ...stuckLeads(stuck)],
    nowMs,
  });
  const scenes = pipe(
    Array.getSomes([
      reopensScene(subject, search),
      whoKnowsScene(leads),
      triageScene(act, subject),
      callRecallScene(search),
      note,
      Option.map(stuck, (evidence) =>
        SceneCandidate.stuck({ strength: STUCK_STRENGTH, stuck: evidence }),
      ),
    ]),
    Array.filter((scene) => HashSet.has(wanted, scene._tag)),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_chat.proactive.act": act,
    "circle_chat.proactive.scenes": Array.map(scenes, ({ _tag }) => _tag).join(","),
  });

  return Option.some({
    subject,
    scenes,
    leads,
    privacy: Option.exists(subject.anchor, ({ message }) => message.source !== "native"),
  } satisfies DetectionSignals);
});
