import type { MemoryScopeKind } from "#schema/scope";
import { Array, pipe, String } from "effect";

const FALLBACK_MEMORY_LIMIT = 12;
const FALLBACK_TEXT_LIMIT = 200;

const HEADER_SUBJECTS = {
  member: (displayName: string) => Array.headNonEmpty(String.split(displayName, " ")),
  circle: (displayName: string) => `The ${displayName} circle`,
  repository: (displayName: string) => displayName,
  workspace: () => "This workspace",
  pair: () => "This direct conversation",
} as const satisfies Record<MemoryScopeKind, (displayName: string) => string>;

export interface ProfileFallbackScope {
  readonly kind: MemoryScopeKind;
  readonly displayName: string;
}

export interface ProfileFallbackMemory {
  readonly text: string;
}

export interface ProfileFallbackOptions {
  readonly scope: ProfileFallbackScope;
  readonly memories: ReadonlyArray<ProfileFallbackMemory>;
}

export const profileFallbackSummary = ({ scope, memories }: ProfileFallbackOptions) => {
  const header = `${HEADER_SUBJECTS[scope.kind](scope.displayName)}: what's known so far`;
  const lines = pipe(
    memories,
    Array.take(FALLBACK_MEMORY_LIMIT),
    Array.map(({ text }) => {
      const points = Array.fromIterable(text);
      const clipped =
        points.length > FALLBACK_TEXT_LIMIT
          ? `${Array.join(Array.take(points, FALLBACK_TEXT_LIMIT - 1), "")}…`
          : text;

      return `- ${clipped}`;
    }),
  );

  return Array.join([header, ...lines], "\n");
};
