import type { HostedRepositoryRecord, HostedRepositoryRow } from "./types";
import { Buffer } from "node:buffer";
import { Effect, Option, Redacted } from "effect";
import { HostedRepositoryLocation } from "./model";

export const HOSTED_REPOSITORY_SELECT = {
  id: true,
  organizationId: true,
  createdByMemberId: true,
  kind: true,
  provider: true,
  name: true,
  codeStorageName: true,
  githubOwner: true,
  githubName: true,
  githubRepositoryId: true,
  defaultBranch: true,
  headSha: true,
  lastPushedAt: true,
  status: true,
  movedToId: true,
  createdAt: true,
  app: { select: { id: true, ownerMemberId: true, archivedAt: true } },
} as const;

const codeStorageLocation = (row: HostedRepositoryRow) =>
  Option.fromNullable(row.codeStorageName).pipe(
    Option.filter(() => row.provider === "CodeStorage"),
    Option.map((name) => HostedRepositoryLocation.CodeStorage({ name })),
  );

const githubLocation = (row: HostedRepositoryRow) =>
  Option.all({
    owner: Option.fromNullable(row.githubOwner),
    name: Option.fromNullable(row.githubName),
    repositoryId: Option.fromNullable(row.githubRepositoryId),
  }).pipe(
    Option.filter(() => row.provider === "GitHub"),
    Option.map(HostedRepositoryLocation.GitHub),
  );

export const toHostedRepositoryRecord = (row: HostedRepositoryRow) =>
  Option.orElse(codeStorageLocation(row), () => githubLocation(row)).pipe(
    Effect.orDieWith(
      () => new Error(`Hosted repository ${row.id} has no ${row.provider} identity`),
    ),
    Effect.map(
      (location) =>
        ({
          id: row.id,
          workspaceId: row.organizationId,
          createdByMemberId: Option.fromNullable(row.createdByMemberId),
          kind: row.kind,
          name: row.name,
          location,
          defaultBranch: row.defaultBranch,
          headSha: Option.fromNullable(row.headSha),
          lastPushedAt: Option.fromNullable(row.lastPushedAt),
          status: row.status,
          movedToId: Option.fromNullable(row.movedToId),
          linkedApp: Option.map(Option.fromNullable(row.app), (app) => ({
            appId: app.id,
            ownerMemberId: Option.fromNullable(app.ownerMemberId),
            archived: app.archivedAt !== null,
          })),
          createdAt: row.createdAt,
        }) satisfies HostedRepositoryRecord,
    ),
  );

export const basicAuthorization = (username: string, secret: Redacted.Redacted<string>) =>
  Redacted.make(`Basic ${Buffer.from(`${username}:${Redacted.value(secret)}`).toString("base64")}`);
