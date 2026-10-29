import type { TeacherLabel, TeacherPassState, TeacherTheme } from "#evals/stories/snapshot/teacher";
import { Array, Data, HashMap, Option, Order } from "effect";
import { jaccard } from "#evals/stories/metrics/partition";

export const TEACHER_THEME_MIN_JACCARD = 0.3;

export interface ThemePair {
  readonly a: string;
  readonly b: string;
  readonly jaccard: number;
}

const BY_WEIGHT = Order.reverse(
  Order.mapInput(Order.number, ({ jaccard: weight }: ThemePair) => weight),
);

export const pairTeacherThemes = (
  left: ReadonlyArray<TeacherTheme>,
  right: ReadonlyArray<TeacherTheme>,
) => {
  const candidates = Array.sort(
    Array.flatMap(left, (a) =>
      Array.filterMap(right, (b) =>
        Option.liftPredicate(
          { a: a.id, b: b.id, jaccard: jaccard(a.unitKeys, b.unitKeys) },
          ({ jaccard: weight }) => weight >= TEACHER_THEME_MIN_JACCARD,
        ),
      ),
    ),
    BY_WEIGHT,
  );

  return Array.reduce(candidates, Array.empty<ThemePair>(), (chosen, pair) =>
    Array.some(chosen, ({ a, b }) => a === pair.a || b === pair.b) ? chosen : [...chosen, pair],
  );
};

export type UnitAgreement = Data.TaggedEnum<{
  Agreed: { readonly label: TeacherLabel };
  Disputed: { readonly a: TeacherLabel; readonly b: TeacherLabel };
  Missing: Record<never, never>;
}>;

export const UnitAgreement = Data.taggedEnum<UnitAgreement>();

export interface AgreementOptions {
  readonly a: TeacherPassState;
  readonly b: TeacherPassState;
  readonly pairs: ReadonlyArray<ThemePair>;
  readonly unitKey: string;
}

export const canonicalTheme = (pairs: ReadonlyArray<ThemePair>, themeId: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(pairs, ({ b }) => b === themeId),
      ({ a }) => a,
    ),
    () => themeId,
  );

export const unitAgreement = ({ a, b, pairs, unitKey }: AgreementOptions) =>
  Option.match(
    Option.all({ left: HashMap.get(a.labels, unitKey), right: HashMap.get(b.labels, unitKey) }),
    {
      onNone: () => UnitAgreement.Missing(),
      onSome: ({ left, right }) => {
        const sameTheme = Option.exists(left.themeId, (leftId) =>
          Option.exists(right.themeId, (rightId) => leftId === canonicalTheme(pairs, rightId)),
        );
        const bothDecoys = left.role !== "theme" && right.role !== "theme";

        return sameTheme || bothDecoys
          ? UnitAgreement.Agreed({ label: left })
          : UnitAgreement.Disputed({ a: left, b: right });
      },
    },
  );
