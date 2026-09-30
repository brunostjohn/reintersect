import type { MemoryExtractionSource, MemoryScopeHandle } from "#source/types";
import type { MemoryHandleKind, MemoryHandleResolution } from "./types";
import { createHandleRegistry } from "@reintersect/effect/utils/handleRegistry";
import { Either, Match } from "effect";

export const MEMORY_HANDLE_PREFIXES = {
  member: "m",
  guest: "g",
  circle: "c",
  repository: "r",
  memory: "e",
  message: "s",
} as const satisfies Record<MemoryHandleKind, string>;

export const scopeHandleKey = Match.type<MemoryScopeHandle>().pipe(
  Match.discriminatorsExhaustive("kind")({
    member: ({ memberHandle }) => `member:${memberHandle}`,
    circle: ({ circleHandle }) => `circle:${circleHandle}`,
    repository: ({ repositoryHandle }) => `repository:${repositoryHandle}`,
    workspace: () => "workspace",
  }),
);

export const createMemoryHandleRegistry = (source: MemoryExtractionSource) => {
  const registry = createHandleRegistry<MemoryHandleKind, MemoryHandleResolution>({
    member: { prefix: MEMORY_HANDLE_PREFIXES.member },
    guest: { prefix: MEMORY_HANDLE_PREFIXES.guest },
    circle: { prefix: MEMORY_HANDLE_PREFIXES.circle },
    repository: { prefix: MEMORY_HANDLE_PREFIXES.repository },
    memory: { prefix: MEMORY_HANDLE_PREFIXES.memory },
    message: { prefix: MEMORY_HANDLE_PREFIXES.message },
  });
  const register = (kind: MemoryHandleKind, handle: string, value: MemoryHandleResolution) =>
    Either.getOrThrowWith(registry.registerExplicit({ kind, handle, value }), (error) => error);

  for (const person of source.people) {
    if (person.external === true) register("guest", person.handle, { kind: "guest", person });
    else register("member", person.handle, { kind: "member", person });
  }
  for (const member of source.members) {
    register("member", member.handle, { kind: "member", person: { ...member, isOwner: false } });
  }
  for (const circle of source.circles) {
    register("circle", circle.handle, { kind: "circle", circle });
  }
  for (const repository of source.repositories) {
    register("repository", repository.handle, { kind: "repository", repository });
  }
  for (const memory of source.existingMemories) {
    register("memory", memory.handle, { kind: "memory", memory });
  }
  for (const message of source.newMessages) {
    register("message", message.handle, { kind: "message", message });
  }

  registry.seal();
  return registry;
};
