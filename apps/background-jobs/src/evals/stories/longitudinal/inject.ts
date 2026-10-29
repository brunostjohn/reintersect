import type { EvalStoryCollab } from "#evals/stories/core/collab";
import type { GoldTheme, StoriesCorpus } from "#evals/stories/corpus/types";
import type { InjectionRecord, LongitudinalStoryState } from "#evals/stories/longitudinal/types";
import { Array, DateTime, Option } from "effect";

export interface InjectionContext {
  readonly corpus: StoriesCorpus;
  readonly theme: GoldTheme;
  readonly collab: EvalStoryCollab;
  readonly week: number;
}

export interface InjectionStep {
  readonly context: InjectionContext;
  readonly state: LongitudinalStoryState;
  readonly at: number;
}

export const recordInjection = (state: LongitudinalStoryState, entry: InjectionRecord) => ({
  ...state,
  injections: [...state.injections, entry],
});

export const personName = (corpus: StoriesCorpus, memberId: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(corpus.members, ({ id }) => id === memberId),
      ({ name }) => name,
    ),
    () => memberId,
  );

export const steerBase = ({ context, state, at }: InjectionStep) => ({
  gate: null,
  memberId: state.personaId,
  name: personName(context.corpus, state.personaId),
  region: Option.none<string>(),
  at: DateTime.unsafeMake(at),
});
