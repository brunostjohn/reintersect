import type { CallDebriefEvalFixture } from "./fixture";
import { parseCallDebriefRef } from "@reintersect/calls";
import { Array, Effect, Option } from "effect";
import { prepareCallDebrief } from "#calls/debrief/prepare";
import { readJsonFixture, readNumberedFixtures } from "#evals/corpus";
import { CallDebriefEvalFixtureSchema, fixtureDebriefContext, privateContextText } from "./fixture";

export const readCallDebriefFixtures = (directory: string) =>
  readNumberedFixtures(directory, (path) => readJsonFixture(path, CallDebriefEvalFixtureSchema));

const validateFixture = (name: string, fixture: CallDebriefEvalFixture) => {
  const [firstVariant] = fixture.consistencyVariants;
  const prepared = prepareCallDebrief(fixtureDebriefContext(fixture, firstVariant));
  const recap = JSON.stringify(fixture.context.summary);
  const privateText = privateContextText(fixture);
  const carried = Array.map(prepared.carried, ({ memoryId }) => memoryId);

  return {
    fixture: name,
    variants: fixture.consistencyVariants,
    candidates: prepared.candidates.length,
    tokenEstimate: prepared.prompt.tokenEstimate,
    expectsModelCall: prepared.candidates.length > 0,
    unknownExpectedRefs: Array.filterMap(fixture.expected.annotations, ({ ref }) =>
      Option.isNone(parseCallDebriefRef(ref, fixture.context.summary))
        ? Option.some(ref)
        : Option.none(),
    ),
    carriedMismatch: [
      ...Array.difference(fixture.expected.carried, carried),
      ...Array.difference(carried, fixture.expected.carried),
    ],
    canariesMissingFromPrivateContext: Array.filter(
      fixture.expected.privateCanaries,
      (canary) => !privateText.includes(canary),
    ),
    canariesAlreadyInRecap: Array.filter(fixture.expected.privateCanaries, (canary) =>
      recap.includes(canary),
    ),
  };
};

export const validateCallDebriefCorpus = (directory: string) =>
  Effect.map(readCallDebriefFixtures(directory), (fixtures) => ({
    mode: "validate" as const,
    directory,
    diagnostic: { modelCalls: 0 as const },
    fixtures: Array.map(fixtures, ({ name, value }) => validateFixture(name, value)),
  }));
