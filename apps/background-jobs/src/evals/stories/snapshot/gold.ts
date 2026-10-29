import type { AuditChoice, DisputedUnit } from "#evals/stories/snapshot/audit";
import type { TeacherLabel, TeacherPassState } from "#evals/stories/snapshot/teacher";
import type { SourceLabel } from "#stories/assign/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { Array, Effect, HashMap, Match, Number, Option, Schema } from "effect";
import { StoryRunRouteSchema } from "#evals/stories/runs/types";
import {
  canonicalTheme,
  pairTeacherThemes,
  UnitAgreement,
  unitAgreement,
} from "#evals/stories/snapshot/align";
import { AUDIT_CHUNK, auditDisputes } from "#evals/stories/snapshot/audit";
import { TEACHER_ROLES, teacherPass } from "#evals/stories/snapshot/teacher";

export const SNAPSHOT_GOLD_VERSION = "2026-10-24.1";

export const GOLD_PROVENANCES = [
  "agreed",
  "auditA",
  "auditB",
  "auditNeither",
  "unjudged",
  "missing",
] as const;

export const SnapshotGoldUnitSchema = Schema.Struct({
  unitKey: Schema.String,
  roomKey: Schema.String,
  role: Schema.Literal(...TEACHER_ROLES, "unlabeled"),
  themeId: Schema.NullOr(Schema.String),
  provenance: Schema.Literal(...GOLD_PROVENANCES),
  passA: Schema.NullOr(Schema.String),
  passB: Schema.NullOr(Schema.String),
});

export type SnapshotGoldUnit = typeof SnapshotGoldUnitSchema.Type;

export const SnapshotGoldThemeSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  roomKey: Schema.String,
  unitKeys: Schema.Array(Schema.String),
});

export const SnapshotRoomStatsSchema = Schema.Struct({
  roomKey: Schema.String,
  units: Schema.Number,
  disputed: Schema.Number,
  teacherCalls: Schema.Number,
  failedTeacherCalls: Schema.Number,
  auditCalls: Schema.Number,
  failedAuditCalls: Schema.Number,
  costUsd: Schema.Number,
});

export const SnapshotGoldSchema = Schema.Struct({
  version: Schema.String,
  organizationId: Schema.String,
  createdAt: Schema.String,
  models: Schema.Struct({ teacher: StoryRunRouteSchema, audit: StoryRunRouteSchema }),
  themes: Schema.Array(SnapshotGoldThemeSchema),
  units: Schema.Array(SnapshotGoldUnitSchema),
  rooms: Schema.Array(SnapshotRoomStatsSchema),
});

export type SnapshotGold = typeof SnapshotGoldSchema.Type;

const labelText = (label: TeacherLabel) => Option.getOrElse(label.themeId, () => label.role);

export interface LabelRoomOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly roomIndex: number;
  readonly roomLabel: string;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
  readonly labels: HashMap.HashMap<string, SourceLabel>;
  readonly privacy: boolean;
}

interface Resolution {
  readonly role: SnapshotGoldUnit["role"];
  readonly themeId: Option.Option<string>;
  readonly provenance: SnapshotGoldUnit["provenance"];
}

const describeWith = (a: TeacherPassState, b: TeacherPassState) => (label: TeacherLabel) =>
  Option.match(label.themeId, {
    onNone: () => (label.role === "oneOff" ? "one-off" : "small talk"),
    onSome: (themeId) =>
      Option.getOrElse(
        Option.map(
          Array.findFirst([...a.themes, ...b.themes], ({ id }) => id === themeId),
          ({ title }) => `the theme "${title}"`,
        ),
        () => "an unnamed theme",
      ),
  });

export const labelRoom = Effect.fn("evals.stories.snapshot.labelRoom")(function* (
  options: LabelRoomOptions,
) {
  const a = yield* teacherPass({
    ...options,
    order: "oldestFirst",
    prefix: `r${options.roomIndex}a`,
  });
  const b = yield* teacherPass({
    ...options,
    order: "newestFirst",
    prefix: `r${options.roomIndex}b`,
  });
  const pairs = pairTeacherThemes(a.themes, b.themes);
  const agreements = Array.map(options.units, (unit) => ({
    unit,
    agreement: unitAgreement({ a, b, pairs, unitKey: unit.draft.sourceKey }),
  }));
  const disputes = Array.filterMap(agreements, ({ unit, agreement }) =>
    UnitAgreement.$is("Disputed")(agreement)
      ? Option.some<DisputedUnit>({
          unit,
          title: Option.getOrElse(
            Option.map(HashMap.get(options.labels, unit.draft.sourceKey), ({ title }) => title),
            () => "Untitled",
          ),
          a: agreement.a,
          b: agreement.b,
        })
      : Option.none(),
  );
  const audits = yield* Effect.forEach(Array.chunksOf(disputes, AUDIT_CHUNK), (chunk) =>
    auditDisputes({ disputes: chunk, describe: describeWith(a, b) }),
  );
  const choices = Array.reduce(
    audits,
    HashMap.empty<string, AuditChoice>(),
    (all, { choices: each }) => HashMap.union(all, each),
  );

  const resolve = ({ unit, agreement }: (typeof agreements)[number]): Resolution =>
    UnitAgreement.$match(agreement, {
      Missing: (): Resolution => ({
        role: "unlabeled",
        themeId: Option.none(),
        provenance: "missing",
      }),
      Agreed: ({ label }): Resolution => ({
        role: label.role,
        themeId: label.themeId,
        provenance: "agreed",
      }),
      Disputed: (disputed) =>
        Option.match(HashMap.get(choices, unit.draft.sourceKey), {
          onNone: (): Resolution => ({
            role: "unlabeled",
            themeId: Option.none(),
            provenance: "unjudged",
          }),
          onSome: (choice) =>
            Match.value(choice).pipe(
              Match.when(
                "a",
                (): Resolution => ({
                  role: disputed.a.role,
                  themeId: disputed.a.themeId,
                  provenance: "auditA",
                }),
              ),
              Match.when(
                "b",
                (): Resolution => ({
                  role: disputed.b.role,
                  themeId: Option.map(disputed.b.themeId, (id) => canonicalTheme(pairs, id)),
                  provenance: "auditB",
                }),
              ),
              Match.orElse(
                (): Resolution => ({
                  role: "oneOff",
                  themeId: Option.none(),
                  provenance: "auditNeither",
                }),
              ),
            ),
        }),
    });

  const units = Array.map(agreements, (entry): SnapshotGoldUnit => {
    const resolved = resolve(entry);
    const key = entry.unit.draft.sourceKey;

    return {
      unitKey: key,
      roomKey: options.roomKey,
      role: resolved.role,
      themeId: Option.getOrNull(resolved.themeId),
      provenance: resolved.provenance,
      passA: Option.getOrNull(Option.map(HashMap.get(a.labels, key), labelText)),
      passB: Option.getOrNull(Option.map(HashMap.get(b.labels, key), labelText)),
    };
  });

  return {
    units,
    themes: Array.filterMap([...a.themes, ...b.themes], (theme) =>
      Option.liftPredicate(
        {
          id: theme.id,
          title: theme.title,
          roomKey: options.roomKey,
          unitKeys: Array.filterMap(units, ({ unitKey, themeId }) =>
            Option.liftPredicate(unitKey, () => themeId === theme.id),
          ),
        },
        ({ unitKeys }) => unitKeys.length >= 2,
      ),
    ),
    stats: {
      roomKey: options.roomKey,
      units: units.length,
      disputed: disputes.length,
      teacherCalls: a.calls + b.calls,
      failedTeacherCalls: a.failedCalls + b.failedCalls,
      auditCalls: audits.length,
      failedAuditCalls: Array.filter(audits, ({ failed }) => failed).length,
      costUsd:
        a.costUsd +
        b.costUsd +
        Number.sumAll(Array.filterMap(audits, ({ costUsd }) => Option.fromNullable(costUsd))),
    },
  };
});
