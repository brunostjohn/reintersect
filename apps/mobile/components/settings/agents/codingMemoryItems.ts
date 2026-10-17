import type { CardSectionItem } from "@/components/lists/types";
import { cardSectionItems } from "@/components/lists/cardSectionItems";

export type CodingMemoryRow<S, R> =
  | { readonly kind: "failed"; readonly key: string }
  | { readonly kind: "loading"; readonly key: string }
  | { readonly kind: "sessionsEmpty"; readonly key: string }
  | { readonly kind: "repositoriesEmpty"; readonly key: string }
  | { readonly kind: "session"; readonly key: string; readonly session: S }
  | { readonly kind: "repository"; readonly key: string; readonly repository: R }
  | {
      readonly kind: "toggle";
      readonly key: string;
      readonly showAll: boolean;
      readonly remaining: number;
    };

export type CodingMemoryItem<S, R> = CardSectionItem<CodingMemoryRow<S, R>>;

const FAILED = { kind: "failed", key: "failed" } as const;
const LOADING = { kind: "loading", key: "loading" } as const;

export interface PersonalCodingRowsOptions<S> {
  readonly failed: boolean;
  readonly loading: boolean;
  readonly sessions: ReadonlyArray<S>;
}

export const personalCodingRows = <S extends { readonly id: string }, R>({
  failed,
  loading,
  sessions,
}: PersonalCodingRowsOptions<S>): ReadonlyArray<CodingMemoryRow<S, R>> => {
  if (sessions.length > 0) {
    return sessions.map((session) => ({ kind: "session" as const, key: session.id, session }));
  }
  if (failed) return [FAILED];
  if (loading) return [LOADING];

  return [{ kind: "sessionsEmpty", key: "empty" }];
};

export interface WorkspaceCodingRowsOptions<R> {
  readonly failed: boolean;
  readonly loaded: boolean;
  readonly repositories: ReadonlyArray<R>;
  readonly showAll: boolean;
  readonly previewLimit: number;
}

export const workspaceCodingRows = <S, R extends { readonly repositoryId: string }>({
  failed,
  loaded,
  repositories,
  showAll,
  previewLimit,
}: WorkspaceCodingRowsOptions<R>): ReadonlyArray<CodingMemoryRow<S, R>> => {
  if (failed) return [FAILED];
  if (!loaded) return [LOADING];
  if (repositories.length === 0) return [{ kind: "repositoriesEmpty", key: "empty" }];

  const listed = showAll ? repositories : repositories.slice(0, previewLimit);
  const remaining = Math.max(repositories.length - previewLimit, 0);

  return [
    ...listed.map((repository) => ({
      kind: "repository" as const,
      key: repository.repositoryId,
      repository,
    })),
    ...(remaining > 0 ? [{ kind: "toggle" as const, key: "toggle", showAll, remaining }] : []),
  ];
};

export interface CodingMemoryItemsOptions<S, R> {
  readonly header: string;
  readonly footer: string | undefined;
  readonly rows: ReadonlyArray<CodingMemoryRow<S, R>>;
}

export const codingMemoryItems = <S, R>({
  header,
  footer,
  rows,
}: CodingMemoryItemsOptions<S, R>): ReadonlyArray<CodingMemoryItem<S, R>> =>
  cardSectionItems({
    sections: [{ key: "coding", header, footer, rows }],
    rowKey: (row) => row.key,
  });
