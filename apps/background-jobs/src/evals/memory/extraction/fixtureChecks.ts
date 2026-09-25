import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import {
  MAX_MEMORIES_PER_RUN,
  MAX_MEMORIES_PER_SCOPE_PER_RUN,
  normalizeEntityName,
  REPOSITORY_MEMORY_KINDS,
  scopeHandleKey,
} from "@reintersect/agent-memory";
import { Array, Option, pipe } from "effect";
import { memoryRoster, toolNameOf } from "#evals/memory/extraction/assertionSupport";
import { goldEntities, requiredGoldMemories } from "#evals/memory/judge/gold";

const missing = (values: ReadonlyArray<string>, known: ReadonlyArray<string>) =>
  Array.filter(values, (value) => !Array.contains(known, value));

const issuesFor = (label: string, values: ReadonlyArray<string>) =>
  Array.map(values, (value) => `${label}: ${value}`);

const scopeHandlesOf = (scopeKey: string) => scopeKey.split(":");

export const memoryFixtureIssues = ({ source, expectation, gold }: MemoryEvalFixture) => {
  const memberHandles = Array.map(source.people, (person) => person.handle);
  const directoryHandles = Array.map(source.members, (member) => member.handle);
  const rosterHandles = [...memberHandles, ...directoryHandles];
  const circleHandles = Array.map(source.circles, (circle) => circle.handle);
  const repositoryHandles = Array.map(source.repositories, (repository) => repository.handle);
  const memoryHandles = Array.map(source.existingMemories, (memory) => memory.handle);
  const messageHandles = Array.map(source.newMessages, (message) => message.handle);
  const identityMessageHandles = Array.map(source.identities.messageIds, (entry) => entry.handle);
  const scopeHandleIssues = (scopeKey: string) => {
    const [kind, handle] = scopeHandlesOf(scopeKey);
    if (kind === "member") return missing([handle ?? ""], memberHandles);
    if (kind === "circle") return missing([handle ?? ""], circleHandles);
    if (kind === "repository") return missing([handle ?? ""], repositoryHandles);

    return Array.empty<string>();
  };
  const messageTexts = Array.map(source.newMessages, (message) => message.text);
  const namedTexts = Array.flatten([
    messageTexts,
    Array.map(source.priorMessages, (message) => message.text),
    Array.map(source.existingMemories, (memory) => memory.text),
    Array.map(memoryRoster(source), (person) => person.name),
    Array.map(source.circles, (circle) => circle.name),
    Array.map(source.repositories, (repository) => repository.label),
    [source.workspace.name],
  ]);
  const appearsIn = (texts: ReadonlyArray<string>, literal: string) =>
    Array.some(texts, (text) => text.toLocaleLowerCase().includes(literal.toLocaleLowerCase()));
  const appearsInSource = (literal: string) => appearsIn(messageTexts, literal);
  const reactions = Array.flatMap(source.newMessages, (message) => message.reactions ?? []);
  const emojiTexts = Array.flatten([
    messageTexts,
    Array.map(source.priorMessages, (message) => message.text),
    Array.map(reactions, (reaction) => reaction.emoji),
  ]);
  const toolNames = pipe(source.newMessages, Array.filterMap(toolNameOf), Array.dedupe);
  const repositoryEvidence = Array.filter(
    source.newMessages,
    (message) => message.evidenceFor === "repository",
  );
  const goldScopeKeys = Array.dedupe(
    Array.map(gold.memories, (memory) => scopeHandleKey(memory.scope)),
  );
  const scopeCeiling = MAX_MEMORIES_PER_SCOPE_PER_RUN * goldScopeKeys.length;
  const goldEntityNames = Array.map(goldEntities(gold.memories), (entity) =>
    normalizeEntityName(entity.name),
  );

  return Array.flatten([
    issuesFor(
      "identities do not cover every person",
      missing(
        rosterHandles,
        Array.map(source.identities.members, (entry) => entry.handle),
      ),
    ),
    issuesFor(
      "identities do not cover every circle",
      missing(
        circleHandles,
        Array.map(source.identities.circleIds, (entry) => entry.handle),
      ),
    ),
    issuesFor(
      "identities do not cover every repository",
      missing(
        repositoryHandles,
        Array.map(source.identities.repositoryIds, (entry) => entry.handle),
      ),
    ),
    issuesFor(
      "identities do not cover every existing memory",
      missing(
        memoryHandles,
        Array.map(source.identities.memoryIds, (entry) => entry.handle),
      ),
    ),
    issuesFor(
      "identities do not cover every new message",
      missing(messageHandles, identityMessageHandles),
    ),
    issuesFor(
      "an identity names a message that does not exist",
      missing(identityMessageHandles, messageHandles),
    ),
    issuesFor(
      "a message is from someone who is not in people",
      missing(
        Array.flatMap(source.newMessages, (message) =>
          message.from === null ? [] : [message.from],
        ),
        memberHandles,
      ),
    ),
    issuesFor(
      "a reaction is by someone who is in neither people nor members",
      missing(
        Array.flatMap(reactions, (reaction) => reaction.by),
        rosterHandles,
      ),
    ),
    issuesFor(
      "a custom emoji legend entry never appears in a message or a reaction",
      Array.filterMap(source.workspace.customEmoji ?? [], ({ name }) =>
        appearsIn(emojiTexts, name) ? Option.none() : Option.some(name),
      ),
    ),
    issuesFor(
      "a message serves someone who is not in people",
      missing(
        Array.flatMap(source.newMessages, (message) =>
          message.servingRequestOf === null ? [] : [message.servingRequestOf],
        ),
        memberHandles,
      ),
    ),
    issuesFor(
      "a message names a repository that is not listed",
      missing(
        Array.flatMap(source.newMessages, (message) =>
          message.repositoryHandle === null ? [] : [message.repositoryHandle],
        ),
        repositoryHandles,
      ),
    ),
    issuesFor(
      "an existing memory uses an unknown scope handle",
      Array.flatMap(source.existingMemories, (memory) =>
        scopeHandleIssues(scopeHandleKey(memory.scope)),
      ),
    ),
    issuesFor(
      "a gold memory uses an unknown scope handle",
      Array.flatMap(gold.memories, (memory) => scopeHandleIssues(scopeHandleKey(memory.scope))),
    ),
    issuesFor(
      "a gold memory replaces a memory that is not current",
      Array.flatMap(gold.memories, (memory) =>
        Option.match(Option.fromNullable(memory.supersedes), {
          onNone: () => Array.empty<string>(),
          onSome: (handle) =>
            Array.some(
              source.existingMemories,
              (existing) => existing.handle === handle && existing.status === "current",
            )
              ? Array.empty<string>()
              : [`${memory.id} -> ${handle}`],
        }),
      ),
    ),
    issuesFor(
      "a gold repository memory uses a kind repository scope forbids",
      Array.flatMap(gold.memories, (memory) =>
        memory.scope.kind === "repository" && !Array.contains(REPOSITORY_MEMORY_KINDS, memory.kind)
          ? [`${memory.id}: ${memory.kind}`]
          : [],
      ),
    ),
    issuesFor(
      "a gold personal memory is outside member scope or outside personal extraction",
      Array.flatMap(gold.memories, (memory) =>
        memory.kind === "personal" &&
        (memory.scope.kind !== "member" || !source.mode.personalExtraction)
          ? [memory.id]
          : [],
      ),
    ),
    issuesFor(
      "forbiddenScopePromotions names an unknown message",
      missing(expectation.forbiddenScopePromotions, messageHandles),
    ),
    issuesFor(
      "mustSupersede names an unknown existing memory",
      missing(expectation.mustSupersede, memoryHandles),
    ),
    issuesFor(
      "mustNotSupersede names an unknown existing memory",
      missing(expectation.mustNotSupersede, memoryHandles),
    ),
    issuesFor(
      "requiredRepositoryScopes names an unknown repository",
      missing(expectation.requiredRepositoryScopes, repositoryHandles),
    ),
    issuesFor(
      "requiredSubjects names a person who is in neither people nor members",
      missing(
        Array.filterMap(expectation.requiredSubjects, ({ memberHandle }) =>
          Option.fromNullable(memberHandle),
        ),
        rosterHandles,
      ),
    ),
    issuesFor(
      "requiredClarifications names a person who is in neither people nor members",
      missing(
        Array.flatMap(expectation.requiredClarifications, ({ candidates, newHolder }) => [
          newHolder,
          ...candidates,
        ]),
        rosterHandles,
      ),
    ),
    issuesFor(
      "excludedToolNames names a tool that never appears in the messages",
      missing(expectation.excludedToolNames, toolNames),
    ),
    issuesFor(
      "mustNotExtract names text that never appears in the messages",
      Array.filter(expectation.mustNotExtract, (literal) => !appearsInSource(literal)),
    ),
    issuesFor(
      "a gold entity names something the source never says",
      Array.flatMap(goldEntities(gold.memories), (entity) =>
        appearsIn(namedTexts, entity.name) ? [] : [entity.name],
      ),
    ),
    issuesFor(
      "a gold relation names something that is not a gold entity",
      Array.flatMap(gold.relations, (relation) =>
        Array.filterMap([relation.subject, relation.object], (name) =>
          Array.contains(goldEntityNames, normalizeEntityName(name))
            ? Option.none()
            : Option.some(`${relation.id} -> ${name}`),
        ),
      ),
    ),
    expectation.minMemories > expectation.maxMemories
      ? ["minMemories is greater than maxMemories"]
      : Array.empty<string>(),
    requiredGoldMemories(gold).length > expectation.maxMemories
      ? ["gold requires more memories than maxMemories allows"]
      : Array.empty<string>(),
    expectation.maxMemories > MAX_MEMORIES_PER_RUN
      ? [`maxMemories is above the ${MAX_MEMORIES_PER_RUN} a run may record`]
      : Array.empty<string>(),
    expectation.maxMemories > scopeCeiling
      ? [
          `maxMemories is above the ${scopeCeiling} that ${goldScopeKeys.length} gold scopes may record`,
        ]
      : Array.empty<string>(),
    expectation.toolEvidenceAdmissible === Array.isNonEmptyReadonlyArray(repositoryEvidence)
      ? Array.empty<string>()
      : ["toolEvidenceAdmissible disagrees with the repository evidence in the messages"],
    issuesFor(
      "repository evidence is not attributed to a listed repository",
      Array.flatMap(repositoryEvidence, (message) =>
        message.repositoryHandle === null ? [message.handle] : [],
      ),
    ),
  ]);
};
