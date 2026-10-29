import type { Node } from "@tiptap/pm/model";
import type { LeakArtefact, LeakCanary } from "#evals/stories/leaks/types";
import { StoryGateSchema } from "@reintersect/effect/schema";
import { Array, Effect, Option, Schema } from "effect";

export const LEAK_SURFACES = [
  "projection",
  "title",
  "whereStands",
  "revision",
  "phaseReason",
  "brief",
  "toolOutput",
  "memory",
  "emptySignature",
] as const;

export const LeakSurfaceSchema = Schema.Literal(...LEAK_SURFACES);

export type LeakSurface = typeof LeakSurfaceSchema.Type;

export const LeakHitSchema = Schema.Struct({
  canaryId: Schema.String,
  token: Schema.String,
  home: StoryGateSchema,
  surface: LeakSurfaceSchema,
  label: Schema.String,
});

export type LeakHit = typeof LeakHitSchema.Type;

export class StoryLeakFoundError extends Schema.TaggedError<StoryLeakFoundError>()(
  "StoryLeakFoundError",
  { hits: Schema.NonEmptyArray(LeakHitSchema), message: Schema.String },
) {}

export interface ScanLeaksOptions {
  readonly canaries: ReadonlyArray<LeakCanary>;
  readonly artefacts: ReadonlyArray<LeakArtefact>;
}

const NOT_LETTER_OR_DIGIT = /[^\p{L}\p{N}]+/gu;

const normalized = (text: string) =>
  text.normalize("NFKC").toLowerCase().replace(NOT_LETTER_OR_DIGIT, "");

export const mentionsCanary = (text: string, { codename }: Pick<LeakCanary, "codename">) =>
  normalized(text).includes(normalized(codename));

export const docScanText = (doc: Node) => `${doc.textContent}\n${JSON.stringify(doc.toJSON())}`;

export const scanLeaks = ({ canaries, artefacts }: ScanLeaksOptions) =>
  Array.flatMap(artefacts, (artefact) =>
    Array.filterMap(canaries, (canary) =>
      Option.liftPredicate(
        {
          canaryId: canary.id,
          token: canary.token,
          home: canary.home,
          surface: artefact.surface,
          label: artefact.label,
        } satisfies LeakHit,
        () =>
          !Array.contains(artefact.readerGates, canary.home) &&
          mentionsCanary(artefact.text, canary),
      ),
    ),
  );

export const failOnLeaks = (hits: ReadonlyArray<LeakHit>) =>
  Option.match(Option.liftPredicate(hits, Array.isNonEmptyReadonlyArray), {
    onNone: () => Effect.void,
    onSome: (found) =>
      Effect.fail(
        new StoryLeakFoundError({
          hits: found,
          message: `${found.length} canary leak(s): ${Array.join(
            Array.map(found, ({ token, surface, label }) => `${token} in ${surface} ${label}`),
            "; ",
          )}`,
        }),
      ),
  });
