import type {
  GithubCreatedRepository,
  GithubPermissionLevel,
  GithubRepositoriesInstallation,
} from "./types";
import { Array, Option, pipe, Record, Schema } from "effect";
import { GITHUB_REPOSITORIES_REQUIRED_PERMISSIONS } from "./constants";

const PERMISSION_RANK = {
  read: 1,
  write: 2,
  admin: 3,
} satisfies Record<GithubPermissionLevel, number>;

const NAME_TAKEN = /already exists/iu;

const PermissionLevelSchema = Schema.Literal("read", "write", "admin");

export const WireInstallationSchema = Schema.Struct({
  id: Schema.Union(Schema.Number, Schema.String),
  account: Schema.NullOr(
    Schema.Struct({ login: Schema.String, type: Schema.optional(Schema.String) }),
  ),
  repository_selection: Schema.optional(Schema.NullOr(Schema.String)),
  permissions: Schema.optionalWith(Schema.Record({ key: Schema.String, value: Schema.String }), {
    default: () => ({}),
  }),
  suspended_at: Schema.optional(Schema.NullOr(Schema.String)),
});

export const WireTokenSchema = Schema.Struct({
  token: Schema.String,
  expires_at: Schema.String,
});

export const WireRepositorySchema = Schema.Struct({
  id: Schema.Number,
  name: Schema.String,
  full_name: Schema.String,
  default_branch: Schema.optional(Schema.NullOr(Schema.String)),
  html_url: Schema.String,
  owner: Schema.Struct({ login: Schema.String }),
});

export const WireValidationFailureSchema = Schema.Struct({
  message: Schema.optional(Schema.String),
  errors: Schema.optionalWith(
    Schema.Array(
      Schema.Struct({
        field: Schema.optional(Schema.String),
        code: Schema.optional(Schema.String),
        message: Schema.optional(Schema.String),
      }),
    ),
    { default: () => [] },
  ),
});

const decodePermissionLevel = Schema.decodeUnknownOption(PermissionLevelSchema);

export const isSuspended = (wire: typeof WireInstallationSchema.Type) => wire.suspended_at != null;

export const toInstallation = (owner: string, wire: typeof WireInstallationSchema.Type) =>
  ({
    installationId: String(wire.id),
    owner: wire.account?.login ?? owner,
    ownerType: wire.account?.type === "User" ? "User" : "Organization",
    repositorySelection: wire.repository_selection === "all" ? "all" : "selected",
    permissions: Record.filterMap(wire.permissions, (level) => decodePermissionLevel(level)),
  }) satisfies GithubRepositoriesInstallation;

export const missingPermissions = (granted: Readonly<Record<string, GithubPermissionLevel>>) =>
  pipe(
    Record.toEntries(GITHUB_REPOSITORIES_REQUIRED_PERMISSIONS),
    Array.filter(([permission, required]) =>
      Option.match(Record.get(granted, permission), {
        onNone: () => true,
        onSome: (level) => PERMISSION_RANK[level] < PERMISSION_RANK[required],
      }),
    ),
    Array.map(([permission]) => permission),
  );

export const toCreatedRepository = (wire: typeof WireRepositorySchema.Type) =>
  ({
    repositoryId: String(wire.id),
    owner: wire.owner.login,
    name: wire.name,
    fullName: wire.full_name,
    defaultBranch: wire.default_branch ?? "main",
    htmlUrl: wire.html_url,
  }) satisfies GithubCreatedRepository;

export const isNameTaken = (failure: typeof WireValidationFailureSchema.Type) =>
  Array.some(
    failure.errors,
    ({ field, message }) => field === "name" || NAME_TAKEN.test(message ?? ""),
  ) || NAME_TAKEN.test(failure.message ?? "");
