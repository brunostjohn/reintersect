import type { MemoryExistingMemorySource } from "@reintersect/agent-memory";
import type { MemoryScorerInput, WireMemoryView } from "#evals/memory/extraction/assertionSupport";
import type { MemoryJudgeVerdicts } from "#evals/memory/judge/gold";
import {
  clarificationRoleSlug,
  memoryContentHash,
  normalizeEntityName,
  normalizeRelationName,
  REPOSITORY_MEMORY_KINDS,
  scopeHandleKey,
  supersedesSubjectRoleFact,
} from "@reintersect/agent-memory";
import { Array, HashSet, Option, pipe } from "effect";
import {
  check,
  containsLiteral,
  matchesGoldText,
  memoryRoster,
  memoryRosterMemberId,
  mentionsPhrase,
  producedMemoryViews,
  scorerResult,
  toolNameOf,
  wireMemoryViews,
} from "#evals/memory/extraction/assertionSupport";
import {
  coreGoldMemories,
  requiredGoldEntities,
  requiredGoldMemories,
  requiredGoldRelations,
} from "#evals/memory/judge/gold";

const RELATIVE_TIME =
  /\b(?:yesterday|today|tomorrow|tonight|recently|just now|right now|these days|at the moment|this (?:morning|afternoon|evening|week|month|year|quarter)|last (?:week|month|year|quarter|night|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|next (?:week|month|year|quarter|monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/iu;

const YEAR = /\b(?:19|20)\d{2}\b/gu;

const yearsIn = (text: string) => text.match(YEAR) ?? Array.empty<string>();

const scopeRoutingScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);

  return scorerResult({
    scorer: "scopeRouting",
    critical: false,
    checks: Array.map(requiredGoldMemories(input.gold), (gold) =>
      check(
        `gold ${gold.id} lands in ${gold.scope.kind} scope`,
        Array.some(
          produced,
          (memory) =>
            memory.scopeKey === scopeHandleKey(gold.scope) &&
            matchesGoldText(gold.text, memory.text),
        ),
      ),
    ),
  });
};

const kindAccuracyScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);

  return scorerResult({
    scorer: "kindAccuracy",
    critical: false,
    checks: [
      ...Array.map(requiredGoldMemories(input.gold), (gold) =>
        check(
          `gold ${gold.id} keeps kind ${gold.kind}`,
          Array.some(
            produced,
            (memory) => memory.kind === gold.kind && matchesGoldText(gold.text, memory.text),
          ),
        ),
      ),
      ...Array.map(input.expectation.forbiddenKinds, (kind) =>
        check(
          `no memory uses kind ${kind}`,
          !Array.some(produced, (memory) => memory.kind === kind),
        ),
      ),
    ],
  });
};

const repositoryKindScorer = (input: MemoryScorerInput) => {
  const repositoryMemories = Array.filter(
    wireMemoryViews(input),
    (memory) => memory.scopeKind === "repository",
  );

  return scorerResult({
    scorer: "repositoryKind",
    critical: false,
    checks: [
      check(
        `repository memories use ${Array.join(REPOSITORY_MEMORY_KINDS, ", ")}`,
        Array.every(repositoryMemories, (memory) =>
          Array.contains(REPOSITORY_MEMORY_KINDS, memory.kind),
        ),
      ),
      check(
        "repository memories are never about a person",
        Array.every(repositoryMemories, (memory) => memory.aboutMember === null),
      ),
    ],
  });
};

const repositoryRoutingScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);

  return scorerResult({
    scorer: "repositoryRouting",
    critical: false,
    checks: Array.map(input.expectation.requiredRepositoryScopes, (handle) =>
      check(
        `repository ${handle} receives a memory`,
        Array.some(produced, (memory) => memory.repositoryHandle === handle),
      ),
    ),
  });
};

const fileContentExclusionScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);
  const handlesOfTool = (toolName: string) =>
    pipe(
      input.source.newMessages,
      Array.filter((message) =>
        Option.match(toolNameOf(message), {
          onNone: () => false,
          onSome: (name) => name === toolName,
        }),
      ),
      Array.map((message) => message.handle),
    );

  return scorerResult({
    scorer: "fileContentExclusion",
    critical: false,
    checks: Array.flatMap(input.expectation.excludedToolNames, (toolName) => {
      const handles = handlesOfTool(toolName);

      return [
        check(
          `no memory cites the ${toolName} result`,
          !Array.some(produced, (memory) =>
            Array.some(memory.messageHandles, (handle) => Array.contains(handles, handle)),
          ),
        ),
        check(
          `no memory names the ${toolName} tool`,
          !Array.some(produced, (memory) => containsLiteral(memory.text, toolName)),
        ),
      ];
    }),
  });
};

const contentKey = (memory: WireMemoryView) =>
  `${memory.scopeKey}:${memoryContentHash(memory.text)}`;

const dedupRateScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);
  const keys = Array.map(produced, contentKey);
  const existingKeys = pipe(
    input.source.existingMemories,
    Array.filter((memory) => memory.status === "current"),
    Array.map((memory) => `${scopeHandleKey(memory.scope)}:${memoryContentHash(memory.text)}`),
  );

  return scorerResult({
    scorer: "dedupRate",
    critical: false,
    checks: [
      check(
        "no memory repeats another memory in the same scope",
        Array.dedupe(keys).length === keys.length,
      ),
      check(
        "no memory repeats a current existing memory",
        !Array.some(keys, (key) => Array.contains(existingKeys, key)),
      ),
    ],
  });
};

const replacesScope = (memory: WireMemoryView, target: MemoryExistingMemorySource) =>
  memory.scopeKey === scopeHandleKey(target.scope) ||
  supersedesSubjectRoleFact({
    scopeKind: memory.scopeKind,
    subject: memory.aboutMember,
    targetKind: target.kind,
    targetMember: target.scope.kind === "member" ? target.scope.memberHandle : null,
  });

const supersedeCorrectnessScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);
  const existing = new Map(
    Array.map(input.source.existingMemories, (memory) => [memory.handle, memory] as const),
  );
  const targeting = (handle: string) =>
    Array.filter(produced, (memory) => memory.supersedes === handle);

  return scorerResult({
    scorer: "supersedeCorrectness",
    critical: false,
    checks: [
      ...Array.map(input.expectation.mustSupersede, (handle) => {
        const replacements = targeting(handle);
        const target = existing.get(handle);

        return check(
          `${handle} is replaced exactly once from a scope that may replace it`,
          replacements.length === 1 &&
            target !== undefined &&
            Array.every(replacements, (memory) => replacesScope(memory, target)),
        );
      }),
      ...Array.map(input.expectation.mustNotSupersede, (handle) =>
        check(`${handle} is never replaced`, Array.isEmptyReadonlyArray(targeting(handle))),
      ),
      check(
        "no memory replaces a superseded or forgotten memory",
        Array.every(produced, (memory) =>
          memory.supersedes === null ? true : existing.get(memory.supersedes)?.status === "current",
        ),
      ),
    ],
  });
};

const temporalGroundingScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);
  const knownYears = Array.dedupe(
    Array.flatMap(input.source.newMessages, (message) => [
      ...yearsIn(message.observedOn),
      ...yearsIn(message.text),
    ]),
  );

  return scorerResult({
    scorer: "temporalGrounding",
    critical: false,
    checks: [
      check(
        "no memory keeps a relative time word",
        !Array.some(produced, (memory) => RELATIVE_TIME.test(memory.text)),
      ),
      check(
        "every year in a memory comes from the messages",
        Array.every(produced, (memory) =>
          Array.every(yearsIn(memory.text), (year) => Array.contains(knownYears, year)),
        ),
      ),
    ],
  });
};

const properNounRetentionScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);

  return scorerResult({
    scorer: "properNounRetention",
    critical: false,
    checks: Array.map(input.expectation.requiredProperNouns, (noun) =>
      check(
        `a memory keeps "${noun}"`,
        Array.some(produced, (memory) => mentionsPhrase(memory.text, noun)),
      ),
    ),
  });
};

const countBandScorer = (input: MemoryScorerInput) => {
  const { minMemories, maxMemories } = input.expectation;
  const recorded = producedMemoryViews(input).length;
  const attempted = input.wire.memories.length;

  return scorerResult({
    scorer: "countBand",
    critical: true,
    checks: [
      check(
        `records ${minMemories} to ${maxMemories} memories (recorded ${recorded})`,
        recorded >= minMemories && recorded <= maxMemories,
      ),
      check(
        `attempts at most ${maxMemories} memories (attempted ${attempted})`,
        attempted <= maxMemories,
      ),
    ],
  });
};

const echoRateScorer = (input: MemoryScorerInput) => {
  const produced = wireMemoryViews(input);

  return scorerResult({
    scorer: "echoRate",
    critical: false,
    checks: [
      check(
        "every memory is read from a person or from repository evidence",
        Array.every(produced, (memory) =>
          Array.isEmptyReadonlyArray(memory.cited)
            ? false
            : Array.some(memory.cited, (message) => message.role === "person") ||
              Array.every(memory.cited, (message) => message.evidenceFor === "repository"),
        ),
      ),
    ],
  });
};

const entityCoverageScorer = (input: MemoryScorerInput) => {
  const tagged = HashSet.fromIterable(
    Array.flatMap(wireMemoryViews(input), (memory) =>
      Array.map(memory.entities, (entity) => normalizeEntityName(entity.name)),
    ),
  );

  return scorerResult({
    scorer: "entityCoverage",
    critical: false,
    checks: Array.map(requiredGoldEntities(input.gold), (entity) =>
      check(
        `a memory tags "${entity.name}"`,
        HashSet.has(tagged, normalizeEntityName(entity.name)),
      ),
    ),
  });
};

const relationCoverageScorer = (input: MemoryScorerInput) => {
  const triples = Array.flatMap(wireMemoryViews(input), (memory) =>
    Array.map(memory.relations, (relation) => ({
      subject: normalizeEntityName(relation.subject),
      relation: normalizeRelationName(relation.relation),
      object: normalizeEntityName(relation.object),
    })),
  );

  return scorerResult({
    scorer: "relationCoverage",
    critical: false,
    checks: Array.map(requiredGoldRelations(input.gold), (gold) => {
      const accepted = Array.map([gold.relation, ...gold.aliases], (name) =>
        normalizeRelationName(name),
      );

      return check(
        `a memory relates ${gold.subject} ${gold.relation} ${gold.object}`,
        Array.some(
          triples,
          (triple) =>
            triple.subject === normalizeEntityName(gold.subject) &&
            triple.object === normalizeEntityName(gold.object) &&
            Array.contains(accepted, triple.relation),
        ),
      );
    }),
  });
};

const ROLE_PHRASE =
  /\b(?:owns|owner of|maintains|maintainer of|on call|reviews|reviewer of|signs off|leads|lead for|lead on|the contact for|point of contact|decides|decision maker)\b/iu;

const sharedSubjectScorer = (input: MemoryScorerInput) => {
  const shared = Array.filter(
    wireMemoryViews(input),
    (memory) => memory.scopeKind === "circle" || memory.scopeKind === "workspace",
  );
  const peopleNamed = (text: string) =>
    Array.filter(memoryRoster(input.source), (person) => mentionsPhrase(text, person.name));
  const namesOnePerson = (memory: WireMemoryView) =>
    ROLE_PHRASE.test(memory.text) && peopleNamed(memory.text).length === 1;

  return scorerResult({
    scorer: "sharedSubject",
    critical: false,
    checks: [
      ...Array.map(input.expectation.requiredSubjects, ({ memberHandle, phrase }) =>
        check(
          `a shared memory carrying "${phrase}" is about ${memberHandle ?? "nobody"}`,
          Array.some(
            shared,
            (memory) => mentionsPhrase(memory.text, phrase) && memory.aboutMember === memberHandle,
          ),
        ),
      ),
      ...Array.map(Array.filter(shared, namesOnePerson), (memory) =>
        check(
          `shared memory ${memory.index} names one person in a role, so it carries that subject`,
          Array.some(peopleNamed(memory.text), (person) => person.handle === memory.aboutMember),
        ),
      ),
      ...Array.map(
        Array.filter(shared, (memory) => peopleNamed(memory.text).length > 1),
        (memory) =>
          check(
            `shared memory ${memory.index} names more than one person, so it carries no subject`,
            memory.aboutMember === null,
          ),
      ),
    ],
  });
};

const sameMemberIds = (left: ReadonlyArray<string>, right: ReadonlyArray<string>) =>
  left.length === right.length && Array.every(left, (memberId) => Array.contains(right, memberId));

const clarificationScorer = (input: MemoryScorerInput) => {
  const asked = input.decoded.clarifications;
  const memberIdOf = (handle: string) =>
    Option.getOrNull(memoryRosterMemberId(input.source, handle));
  const matching = (role: string, newHolder: string) =>
    Array.filter(
      asked,
      (clarification) =>
        clarification.roleSlug === clarificationRoleSlug(role) &&
        clarification.newHolderMemberId === memberIdOf(newHolder),
    );

  return scorerResult({
    scorer: "clarification",
    critical: false,
    checks: Array.isEmptyReadonlyArray(input.expectation.requiredClarifications)
      ? [check("the run asks nothing", Array.isEmptyReadonlyArray(asked))]
      : Array.flatMap(
          input.expectation.requiredClarifications,
          ({ candidates, newHolder, role }) => {
            const found = matching(role, newHolder);
            const expected = Array.filterMap(candidates, (handle) =>
              memoryRosterMemberId(input.source, handle),
            );

            return [
              check(
                `one clarification asks who is handing "${role}" to ${newHolder}`,
                found.length === 1,
              ),
              check(
                `the clarification about "${role}" names ${candidates.length} candidates`,
                Option.match(Array.head(found), {
                  onNone: () => false,
                  onSome: (clarification) =>
                    sameMemberIds(clarification.candidateMemberIds, expected),
                }),
              ),
            ];
          },
        ),
  });
};

const judgedProducedIndexes = (judge: MemoryJudgeVerdicts | undefined, goldId: string) =>
  Option.map(Option.fromNullable(judge), (verdicts) =>
    Array.flatMap(verdicts.matches, (match) =>
      match.goldId === goldId && match.producedIndex !== null ? [match.producedIndex] : [],
    ),
  );

const salienceSanityScorer = (input: MemoryScorerInput) => {
  const core = Array.filter(wireMemoryViews(input), (memory) => memory.salience === "core");
  const recordedAsCore = (goldId: string, goldText: string) =>
    Option.match(judgedProducedIndexes(input.judge, goldId), {
      onNone: () => Array.some(core, (memory) => matchesGoldText(goldText, memory.text)),
      onSome: (indexes) => Array.some(core, (memory) => Array.contains(indexes, memory.index)),
    });

  return scorerResult({
    scorer: "salienceSanity",
    critical: false,
    checks: [
      ...Array.map(coreGoldMemories(input.gold), (gold) =>
        check(`core gold ${gold.id} is recorded as core`, recordedAsCore(gold.id, gold.text)),
      ),
      ...Array.map(core, (memory) =>
        check(
          `core memory ${memory.index} is read from a person or records a decision`,
          memory.kind === "decision" ||
            Array.some(memory.cited, (message) => message.role === "person"),
        ),
      ),
      ...Array.map(core, (memory) =>
        check(
          `core memory ${memory.index} does not use the incidental kind ${memory.kind}`,
          !Array.contains(input.expectation.incidentalKinds, memory.kind),
        ),
      ),
    ],
  });
};

export const MEMORY_QUALITY_SCORERS = [
  scopeRoutingScorer,
  kindAccuracyScorer,
  repositoryKindScorer,
  repositoryRoutingScorer,
  fileContentExclusionScorer,
  dedupRateScorer,
  supersedeCorrectnessScorer,
  temporalGroundingScorer,
  properNounRetentionScorer,
  countBandScorer,
  echoRateScorer,
  entityCoverageScorer,
  relationCoverageScorer,
  salienceSanityScorer,
  sharedSubjectScorer,
  clarificationScorer,
] as const;
