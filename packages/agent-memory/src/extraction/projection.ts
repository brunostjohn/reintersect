import type { MemoryExtractionSource, MemoryModelInput } from "#source/types";
import { createMemoryHandleRegistry } from "./handles";

const projectModelInput = (source: MemoryExtractionSource): MemoryModelInput => ({
  mode: source.mode,
  currentDate: source.currentDate,
  workspace: source.workspace,
  people: source.people.map(({ personId: _personId, ...person }) => person),
  peopleProfiles: source.peopleProfiles,
  members: source.members,
  circles: source.circles,
  repositories: source.repositories,
  existingMemories: source.existingMemories,
  priorMessages: source.priorMessages,
  newMessages: source.newMessages,
});

export const projectMemorySource = (source: MemoryExtractionSource) => ({
  modelInput: projectModelInput(source),
  registry: createMemoryHandleRegistry(source),
  identities: source.identities,
});

export type ProjectedMemorySource = ReturnType<typeof projectMemorySource>;
