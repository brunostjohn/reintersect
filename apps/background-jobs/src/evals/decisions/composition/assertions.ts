import type {
  DecidedDecisionExtraction,
  DecisionComposition,
  DecisionCompositionSegment,
} from "@reintersect/decisions";
import { Array, HashSet, Option, pipe } from "effect";
import { numericTokens, sentenceCount, substantiallyMatches, wordCount } from "#evals/text";

type AssertionSeverity = "critical" | "minor" | "prose";

interface Assertion {
  label: string;
  passed: boolean;
  severity: AssertionSeverity;
}

const critical = (label: string, passed: boolean): Assertion => ({
  label,
  passed,
  severity: "critical",
});
const minor = (label: string, passed: boolean): Assertion => ({ label, passed, severity: "minor" });
const prose = (label: string, passed: boolean): Assertion => ({ label, passed, severity: "prose" });
const segmentText = (segments: readonly DecisionCompositionSegment[]) =>
  pipe(
    segments,
    Array.map((segment) => (segment.type === "text" ? segment.text : "member")),
    Array.join(" "),
  );

export const scoreDecisionComposition = (
  extraction: DecidedDecisionExtraction,
  composition: DecisionComposition,
) => {
  const contextText = Array.map(composition.context, (section) => ({
    title: section.title,
    text: segmentText(section.content),
    memberIds: pipe(
      section.content,
      Array.filterMap((segment) =>
        segment.type === "member" ? Option.some(segment.memberId) : Option.none(),
      ),
      HashSet.fromIterable,
    ),
  }));
  const summarySection = {
    title: "summary",
    text: segmentText(composition.summary),
    memberIds: pipe(
      composition.summary,
      Array.filterMap((segment) =>
        segment.type === "member" ? Option.some(segment.memberId) : Option.none(),
      ),
      HashSet.fromIterable,
    ),
  };
  const attributableSections = [summarySection, ...contextText];
  const composedText = pipe(
    [segmentText(composition.summary), ...Array.map(contextText, (section) => section.text)],
    Array.join(" "),
  );
  const composedNumbers = numericTokens(composedText);
  const basisEvidenceIds = HashSet.fromIterable(extraction.decision.evidenceIds);
  const basisEvidence = Array.filter(extraction.evidence, (item) =>
    HashSet.has(basisEvidenceIds, item.id),
  );
  const numberAssertions = pipe(
    basisEvidence,
    Array.flatMap((item) =>
      pipe(
        numericTokens(item.statement),
        Array.fromIterable,
        Array.map((number) =>
          critical(
            `basis evidence ${item.id} preserves number: ${number}`,
            HashSet.has(composedNumbers, number),
          ),
        ),
      ),
    ),
  );
  const carriedItems = [
    ...Array.map(extraction.goals, (goal) => ({ label: `goal ${goal.id}`, ...goal })),
    ...Array.map(basisEvidence, (item) => ({ label: `basis evidence ${item.id}`, ...item })),
  ];
  const carriedAssertions = Array.flatMap(carriedItems, (item) => {
    const statedIn = Array.filter(attributableSections, (section) =>
      substantiallyMatches(item.statement, section.text),
    );

    return [
      minor(
        `${item.label} is carried into the composition`,
        Array.isNonEmptyReadonlyArray(statedIn),
      ),
      ...(item.contributors.length === 0
        ? Array.empty<Assertion>()
        : [
            prose(
              `${item.label} names a contributor where it is stated`,
              Array.some(statedIn, (section) =>
                Array.some(item.contributors, (contributor) =>
                  HashSet.has(section.memberIds, contributor.memberId),
                ),
              ),
            ),
          ]),
    ];
  });
  const contributingMembers = pipe(
    [extraction.decision, ...extraction.goals, ...extraction.evidence, ...extraction.options],
    Array.flatMap((node) => Array.map(node.contributors, (contributor) => contributor.memberId)),
    Array.appendAll(Array.map(extraction.actionItems, (item) => item.ownerMemberId)),
    HashSet.fromIterable,
  );
  const attributionAssertions = Array.flatMap(attributableSections, (section) =>
    pipe(
      section.memberIds,
      Array.fromIterable,
      Array.map((memberId) =>
        critical(
          `${section.title} names ${memberId}, who contributed to the decision`,
          HashSet.has(contributingMembers, memberId),
        ),
      ),
    ),
  );
  const substanceAssertions = Array.flatMap(contextText, (section) => [
    prose(`${section.title} contains at least two sentences`, sentenceCount(section.text) >= 2),
    prose(`${section.title} contains at least 15 words`, wordCount(section.text) >= 15),
  ]);
  const assertions = [
    ...numberAssertions,
    ...carriedAssertions,
    ...attributionAssertions,
    ...substanceAssertions,
  ];
  const passed = Array.filter(assertions, (item) => item.passed).length;
  const failuresBySeverity = (severity: AssertionSeverity) =>
    Array.filter(assertions, (item) => item.severity === severity && !item.passed).length;

  return {
    passed,
    total: assertions.length,
    score: assertions.length === 0 ? 0 : passed / assertions.length,
    critical: failuresBySeverity("critical"),
    minor: failuresBySeverity("minor"),
    prose: failuresBySeverity("prose"),
    assertions,
  };
};
