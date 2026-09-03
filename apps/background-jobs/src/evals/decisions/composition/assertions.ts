import type { DecidedDecisionExtraction, DecisionComposition } from "@reintersect/decisions";
import type { CompositionAssertionSeverity } from "#evals/decisions/composition/types";
import { countPlainMemberNamesInText } from "@reintersect/decisions";
import { Array, HashSet, Option, pipe } from "effect";
import {
  citedSegments,
  compositionAssertion,
  compositionSections,
  expressedSegments,
  isAlternativesSection,
  isMinutesStyle,
  summaryHasTargetDensity,
  titleMatchesDecision,
  usesSentenceCase,
} from "#evals/decisions/composition/assertionSupport";
import { quantitativeAssertions } from "#evals/decisions/composition/quantitativeAssertions";
import { DECISION_COMPOSITION_RULER_VERSION } from "#evals/decisions/versions";
import { wordCount } from "#evals/text";

const requiredReferences = (extraction: DecidedDecisionExtraction) => {
  const goals = HashSet.fromIterable(extraction.decision.goalIds);
  const evidence = HashSet.fromIterable(extraction.decision.evidenceIds);

  return [
    ...Array.filterMap(extraction.goals, (node) =>
      HashSet.has(goals, node.id)
        ? Option.some({
            label: `goal ${node.id}`,
            reference: { type: "goal" as const, id: node.id },
            node,
          })
        : Option.none(),
    ),
    ...Array.filterMap(extraction.evidence, (node) =>
      HashSet.has(evidence, node.id)
        ? Option.some({
            label: `basis evidence ${node.id}`,
            reference: { type: "evidence" as const, id: node.id },
            node,
          })
        : Option.none(),
    ),
  ];
};

const requiredNodeAssertions = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const sections = compositionSections(composition);

  return Array.flatMap(requiredReferences(extraction), ({ label, reference, node }) => {
    const cited = citedSegments(sections, reference);
    const expressed = expressedSegments(sections, reference, node.statement);
    const structural = compositionAssertion(
      "missing-required-node",
      "minor",
      `${label} is referenced by the composition`,
      Array.isNonEmptyReadonlyArray(cited),
    );
    const semantic = compositionAssertion(
      "node-referenced-but-not-expressed",
      "minor",
      `${label} is expressed where it is referenced`,
      Array.isNonEmptyReadonlyArray(expressed),
    );
    const attribution =
      reference.type === "evidence" && node.contributors.length > 0
        ? [
            compositionAssertion(
              "attribution-error",
              "prose",
              `${label} names a contributor where it is stated`,
              Array.some(
                sections,
                (section) =>
                  Array.some(expressed, (segment) => segment.section === section.title) &&
                  Array.some(node.contributors, (contributor) =>
                    HashSet.has(section.memberIds, contributor.memberId),
                  ),
              ),
            ),
          ]
        : [];

    return [structural, semantic, ...attribution];
  });
};

const attributionAssertions = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const contributingMembers = pipe(
    [extraction.decision, ...extraction.goals, ...extraction.evidence, ...extraction.options],
    Array.flatMap((node) => Array.map(node.contributors, (contributor) => contributor.memberId)),
    Array.appendAll(Array.map(extraction.actionItems, (item) => item.ownerMemberId)),
    HashSet.fromIterable,
  );

  return Array.flatMap(compositionSections(composition), (section) =>
    pipe(
      section.memberIds,
      Array.fromIterable,
      Array.map((memberId) =>
        compositionAssertion(
          "attribution-error",
          "critical",
          `${section.title} names ${memberId}, who contributed to the decision`,
          HashSet.has(contributingMembers, memberId),
        ),
      ),
    ),
  );
};

const contextText = (composition: DecisionComposition, index: number) =>
  pipe(
    composition.context[index]?.content ?? [],
    Array.filterMap((segment) =>
      segment.type === "text" ? Option.some(segment.text) : Option.none(),
    ),
    Array.join(" "),
  );

const proseAssertions = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const sections = compositionSections(composition);

  return [
    compositionAssertion(
      "node-referenced-but-not-expressed",
      "minor",
      "title expresses the governing decision",
      titleMatchesDecision(extraction.decision.statement, composition.title),
    ),
    compositionAssertion(
      "schema-or-format",
      "prose",
      "summary contains 35 to 70 words",
      summaryHasTargetDensity(composition),
    ),
    compositionAssertion(
      "minutes-style-summary",
      "prose",
      "summary avoids meeting-minutes phrasing",
      !isMinutesStyle(composition),
    ),
    compositionAssertion(
      "schema-or-format",
      "prose",
      "record avoids em dashes",
      !Array.some([composition.title, ...Array.map(sections, (section) => section.text)], (text) =>
        text.includes("—"),
      ),
    ),
    ...Array.flatMap(composition.context, (section, index) => [
      compositionAssertion(
        "schema-or-format",
        "prose",
        `${section.title} uses sentence case`,
        usesSentenceCase(section.title),
      ),
      compositionAssertion(
        "schema-or-format",
        "prose",
        `${section.title} contains at least 15 words`,
        wordCount(contextText(composition, index)) >= 15,
      ),
      compositionAssertion(
        "alternative-duplication",
        "prose",
        `${section.title} does not duplicate the alternatives section`,
        !isAlternativesSection(section.title),
      ),
    ]),
  ];
};

export const scoreDecisionComposition = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const quantitative = quantitativeAssertions(extraction, composition);
  const assertions = [
    ...requiredNodeAssertions(extraction, composition),
    ...quantitative.assertions,
    ...attributionAssertions(extraction, composition),
    ...proseAssertions(extraction, composition),
  ];
  const passed = Array.filter(assertions, (item) => item.passed).length;
  const failuresBySeverity = (severity: CompositionAssertionSeverity) =>
    Array.filter(assertions, (item) => item.severity === severity && !item.passed).length;

  return {
    rulerVersion: DECISION_COMPOSITION_RULER_VERSION,
    passed,
    total: assertions.length,
    score: assertions.length === 0 ? 0 : passed / assertions.length,
    critical: failuresBySeverity("critical"),
    minor: failuresBySeverity("minor"),
    prose: failuresBySeverity("prose"),
    diagnostics: {
      plainMemberNameInText: countPlainMemberNamesInText({
        composition,
        members: extraction.members,
      }),
      quantitative: quantitative.diagnostics,
    },
    assertions,
  };
};
