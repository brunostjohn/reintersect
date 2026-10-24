import type { CircleAgentRosterMember, UnpromptedHintMaterial } from "#circleAgent/contextTypes";
import type { CircleAgentEvalOrigin } from "#evals/circleAgent/sceneSchemas";
import type { CircleAgentEvalInput } from "#evals/circleAgent/types";
import { Array, Match, Option, pipe } from "effect";
import { UnpromptedOriginMaterial } from "#circleAgent/contextTypes";
import { circleAgentModeTraits } from "#circleAgent/modes";

export const EVAL_POST_ID = "post-eval";

export const isUnprompted = ({ mode }: Pick<CircleAgentEvalInput, "mode">) =>
  circleAgentModeTraits(mode).requester === "none";

const rosterMembers = (input: CircleAgentEvalInput, ids: ReadonlyArray<string>) =>
  Array.filterMap(ids, (id) =>
    Option.map(
      Array.findFirst(input.roster, (member) => member.id === id),
      ({ name }): CircleAgentRosterMember => ({ memberId: id, name }),
    ),
  );

const everyone = (input: CircleAgentEvalInput) =>
  Array.map(input.roster, ({ id, name }): CircleAgentRosterMember => ({ memberId: id, name }));

export const mentionableOf = (input: CircleAgentEvalInput, origin: CircleAgentEvalOrigin) =>
  Match.value(origin).pipe(
    Match.when({ kind: "reason" }, ({ candidates }) => rosterMembers(input, candidates)),
    Match.when({ kind: "overlap" }, ({ drivers }) => rosterMembers(input, drivers)),
    Match.when({ kind: "routine" }, () => everyone(input)),
    Match.when({ kind: "watch" }, () => everyone(input)),
    Match.exhaustive,
  );

export const citationsOf = (origin: CircleAgentEvalOrigin) =>
  Match.value(origin).pipe(
    Match.when({ kind: "reason" }, ({ citations }) => citations),
    Match.when({ kind: "overlap" }, ({ citations, home, other }) =>
      Array.dedupe([...citations, home.permalink, other.permalink]),
    ),
    Match.when({ kind: "routine" }, () => Array.empty<string>()),
    Match.when({ kind: "watch" }, ({ hits }) => Array.map(hits, ({ permalink }) => permalink)),
    Match.exhaustive,
  );

export const originMaterialOf = (origin: CircleAgentEvalOrigin) =>
  Match.value(origin).pipe(
    Match.when({ kind: "reason" }, ({ brief }) => UnpromptedOriginMaterial.Reason({ brief })),
    Match.when({ kind: "overlap" }, ({ brief, home, other }) =>
      UnpromptedOriginMaterial.Overlap({
        brief,
        home: { ...home, postId: EVAL_POST_ID, brief: Option.none() },
        other: { ...other, brief: Option.some(other.brief) },
      }),
    ),
    Match.when({ kind: "routine" }, ({ title, instruction, plannedAt }) =>
      UnpromptedOriginMaterial.Routine({ title, instruction, plannedAt: new Date(plannedAt) }),
    ),
    Match.when({ kind: "watch" }, ({ topic, description, hits }) =>
      UnpromptedOriginMaterial.Watch({
        topic,
        description,
        hits: Array.map(hits, ({ title, permalink }) => ({ title, permalink })),
      }),
    ),
    Match.exhaustive,
  );

export const hintOf = (origin: CircleAgentEvalOrigin) =>
  Match.value(origin).pipe(
    Match.when({ kind: "reason" }, ({ hint }) =>
      Option.map(
        Option.fromNullable(hint),
        ({ answer, sources }): UnpromptedHintMaterial => ({
          answer,
          sources: Array.map(sources, ({ label, link }) => ({
            label,
            link: Option.fromNullable(link),
          })),
        }),
      ),
    ),
    Match.orElse(() => Option.none<UnpromptedHintMaterial>()),
  );

export const evalCitations = (input: CircleAgentEvalInput) =>
  pipe(
    Option.fromNullable(input.origin),
    Option.filter(() => circleAgentModeTraits(input.mode).citationRequired),
    Option.map(citationsOf),
  );

export const allowedMentionIds = (input: CircleAgentEvalInput) =>
  Option.match(Option.fromNullable(input.origin), {
    onNone: () => Array.map(input.roster, ({ id }) => id),
    onSome: (origin) => Array.map(mentionableOf(input, origin), ({ memberId }) => memberId),
  });
