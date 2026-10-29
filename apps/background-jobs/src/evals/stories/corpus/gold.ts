import type { CorpusSources, GoldTheme, GoldUnit, ThemeSpec } from "#evals/stories/corpus/types";
import type { LoadedStoryUnit } from "#stories/units/types";
import { StoryAudience, type StoryGate, StoryGateSchema } from "@reintersect/effect/schema";
import { Array, HashMap, Option, Order, pipe, Schema } from "effect";
import { sourceGoldByUnitKey } from "#evals/stories/corpus/units";
import { roomAudience } from "#stories/themes/room";
import { StoryUnitEligibility } from "#stories/units/types";

export interface GoldOfOptions {
  readonly themes: ReadonlyArray<ThemeSpec>;
  readonly sources: CorpusSources;
  readonly units: ReadonlyArray<LoadedStoryUnit>;
}

const gateOfDraft = ({ draft }: LoadedStoryUnit) =>
  Schema.decodeUnknownOption(StoryGateSchema)(draft.gateKey);

const themeAudience = (theme: ThemeSpec, gates: ReadonlyArray<Option.Option<StoryGate>>) =>
  pipe(
    Option.liftPredicate(theme, ({ kind }) => kind === "private"),
    Option.flatMap(() => Option.flatten(Array.head(gates))),
    Option.match({
      onNone: () => StoryAudience.Workspace(),
      onSome: (gate) => StoryAudience.Gated({ gate }),
    }),
  );

const byStart = Order.mapInput(Order.number, ({ startedAtMs }: GoldUnit) => startedAtMs);

interface DraftGold {
  readonly unit: LoadedStoryUnit;
  readonly themeId: Option.Option<string>;
  readonly role: GoldUnit["role"];
  readonly gate: Option.Option<StoryGate>;
}

const draftGold = ({ sources, units }: GoldOfOptions) => {
  const goldByKey = sourceGoldByUnitKey(sources);

  return Array.filterMap(units, (unit) =>
    Option.map(
      HashMap.get(goldByKey, unit.draft.sourceKey),
      (gold): DraftGold => ({
        unit,
        themeId: gold.themeId,
        role: gold.role,
        gate: gateOfDraft(unit),
      }),
    ),
  );
};

export const goldOf = (options: GoldOfOptions) => {
  const drafts = draftGold(options);
  const audiences = HashMap.fromIterable(
    Array.map(options.themes, (theme) => {
      const gates = Array.filterMap(drafts, ({ themeId, gate }) =>
        Option.as(
          Option.filter(themeId, (id) => id === theme.id),
          gate,
        ),
      );

      return [theme.id, themeAudience(theme, gates)] as const;
    }),
  );

  const units = Array.map(
    drafts,
    ({ unit, themeId, role, gate }): GoldUnit => ({
      unitKey: unit.draft.sourceKey,
      kind: unit.draft.kind,
      themeId,
      role,
      gate,
      gateKey: unit.draft.gateKey,
      roomKey: unit.draft.roomKey,
      audience: pipe(
        Option.flatMap(themeId, (id) => HashMap.get(audiences, id)),
        Option.getOrElse(() => roomAudience(gate)),
      ),
      eligible: StoryUnitEligibility.$is("Eligible")(unit.draft.eligibility),
      startedAtMs: unit.draft.startedAt.getTime(),
    }),
  );

  const themes = Array.filterMap(options.themes, (theme) => {
    const members = Array.sort(
      Array.filter(units, ({ themeId }) => Option.contains(themeId, theme.id)),
      byStart,
    );

    return Option.map(
      Option.liftPredicate(members, Array.isNonEmptyArray),
      (themed): GoldTheme => ({
        id: theme.id,
        title: theme.title,
        emoji: theme.emoji,
        kind: theme.kind,
        audience: pipe(
          HashMap.get(audiences, theme.id),
          Option.getOrElse(() => StoryAudience.Workspace()),
        ),
        unitKeys: Array.map(themed, ({ unitKey }) => unitKey),
        roomKeys: Array.dedupe(Array.map(themed, ({ roomKey }) => roomKey)),
        publicFromMs: pipe(
          Option.liftPredicate(theme, ({ kind }) => kind === "promotion"),
          Option.flatMap(() => Array.findFirst(themed, ({ gate }) => Option.isNone(gate))),
          Option.map(({ startedAtMs }) => startedAtMs),
        ),
      }),
    );
  });

  return { units, themes };
};
