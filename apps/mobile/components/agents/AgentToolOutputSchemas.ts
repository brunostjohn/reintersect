import { Option, Schema } from "effect";

const Change = Schema.Struct({
  path: Schema.String,
  status: Schema.Literal("created", "modified", "deleted", "renamed"),
  patch: Schema.String,
  binary: Schema.Boolean,
  additions: Schema.Number,
  deletions: Schema.Number,
});
export const Changes = Schema.Struct({
  changes: Schema.Array(Change),
  summary: Schema.optional(Schema.String),
});
export const Files = Schema.Struct({
  files: Schema.Array(Schema.Struct({ attachmentId: Schema.String, fileName: Schema.String })),
});
export const Commit = Schema.Struct({
  message: Schema.String,
  sha: Schema.String,
  filesChanged: Schema.Number,
  files: Schema.Array(Schema.Struct({ path: Schema.String })),
});
export const PullRequest = Schema.Struct({
  url: Schema.String,
  title: Schema.String,
  repository: Schema.String,
  number: Schema.Number,
});
const Preview = Schema.Struct({
  previewId: Schema.String,
  url: Schema.String,
  name: Schema.optional(Schema.String),
  status: Schema.String,
});
export const Previews = Schema.Struct({ previews: Schema.Array(Preview) });
export const Asset = Schema.Struct({
  assetId: Schema.String,
  fileName: Schema.String,
  mediaCategory: Schema.String,
  summary: Schema.optional(Schema.String),
});
export const AssetInput = Schema.Struct({
  assetId: Schema.String,
  page: Schema.optional(Schema.Number),
});
export const AssetResults = Schema.Struct({
  results: Schema.Array(
    Schema.Struct({
      kind: Schema.String,
      number: Schema.Number,
      label: Schema.String,
      excerpt: Schema.String,
      startMs: Schema.optional(Schema.Number),
    }),
  ),
});
export const Todos = Schema.Struct({
  todos: Schema.optional(
    Schema.Array(Schema.Struct({ id: Schema.String, title: Schema.String, status: Schema.String })),
  ),
});
const LinkedSearchResult = Schema.Struct({
  kind: Schema.Literal("circle", "conversation", "decision", "file", "person", "reply"),
  url: Schema.String,
  title: Schema.optional(Schema.String),
  name: Schema.optional(Schema.String),
  fileName: Schema.optional(Schema.String),
  excerpt: Schema.optional(Schema.String),
});
const AppObjectSearchResult = Schema.Struct({
  kind: Schema.Literal("appObject"),
  appId: Schema.String,
  appName: Schema.String,
  title: Schema.String,
  subtitle: Schema.NullOr(Schema.String),
  excerpt: Schema.String,
  url: Schema.String,
});
export const SearchResult = Schema.Union(LinkedSearchResult, AppObjectSearchResult);
export const SearchResults = Schema.Struct({ results: Schema.Array(Schema.Unknown) });
export const Command = Schema.Struct({
  commandId: Schema.String,
  command: Schema.String,
  status: Schema.String,
  output: Schema.optional(Schema.String),
  head: Schema.optional(Schema.String),
  tail: Schema.optional(Schema.String),
  diagnostic: Schema.optional(Schema.String),
  exitCode: Schema.optional(Schema.Number),
});
export const Progress = Schema.Struct({ update: Schema.String });
export const Summary = Schema.Struct({ summary: Schema.String });
export const Reason = Schema.Struct({ reason: Schema.String });

export const decoded = <A, I>(schema: Schema.Schema<A, I, never>, value: unknown): A | null =>
  Option.getOrNull(Schema.decodeUnknownOption(schema)(value));
