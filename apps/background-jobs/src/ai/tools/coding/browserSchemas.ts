import { Schema } from "effect";

export const BrowserRef = Schema.String.pipe(
  Schema.minLength(1),
  Schema.maxLength(64),
  Schema.annotations({
    description: "Exact ref from the latest BrowserSnapshot or action result, such as e12.",
  }),
);

export const BrowserElement = Schema.String.pipe(
  Schema.maxLength(256),
  Schema.annotations({
    description:
      "Short human description of the element, such as 'Sign in button', used in errors and activity labels.",
  }),
);

const BrowserUrl = Schema.String.pipe(
  Schema.pattern(/^(https?:\/\/|file:\/\/|about:blank$)/u),
  Schema.maxLength(2048),
  Schema.annotations({
    description:
      "Absolute http, https, or file URL to open. Loopback URLs such as http://127.0.0.1:5173/ reach apps inside the sandbox.",
  }),
);

const BrowserConsoleEntry = Schema.Struct({ type: Schema.String, text: Schema.String });

export const BrowserTab = Schema.Struct({
  index: Schema.NonNegativeInt,
  url: Schema.String,
  title: Schema.String,
  current: Schema.Boolean,
});

const BrowserDialog = Schema.Struct({
  type: Schema.String,
  message: Schema.String,
  defaultValue: Schema.optionalWith(Schema.String, { nullable: true }),
});

const BrowserPageFields = {
  url: Schema.String,
  title: Schema.String,
  snapshot: Schema.String,
  snapshotKind: Schema.Literal("full", "incremental", "unchanged"),
  truncated: Schema.Boolean,
  newConsoleMessages: Schema.Array(BrowserConsoleEntry),
  dialog: Schema.optionalWith(BrowserDialog, { nullable: true }),
};

export const BrowserActionResult = Schema.Struct({
  ...BrowserPageFields,
  tabs: Schema.optionalWith(Schema.Array(BrowserTab), { nullable: true }),
});
export type BrowserActionResult = typeof BrowserActionResult.Type;

export const BrowserPartialPageFields = {
  url: Schema.optional(Schema.String),
  title: Schema.optional(Schema.String),
  snapshot: Schema.optional(Schema.String),
  snapshotKind: Schema.optional(Schema.Literal("full", "incremental", "unchanged")),
  truncated: Schema.optional(Schema.Boolean),
  newConsoleMessages: Schema.optional(Schema.Array(BrowserConsoleEntry)),
  dialog: Schema.optionalWith(BrowserDialog, { nullable: true }),
};

export const BrowserSnapshotResult = Schema.Struct({
  url: Schema.String,
  title: Schema.String,
  snapshot: Schema.String,
  snapshotKind: Schema.Literal("full", "incremental", "unchanged"),
  truncated: Schema.Boolean,
});

export const BrowserFindResult = Schema.Struct({
  matches: Schema.Array(
    Schema.Struct({
      line: Schema.String,
      ref: Schema.optionalWith(Schema.String, { nullable: true }),
    }),
  ),
  count: Schema.NonNegativeInt,
  truncated: Schema.Boolean,
});

export const BrowserNavigateParameters = { url: BrowserUrl };

export const BrowserOpenPreviewParameters = {
  previewId: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(256),
    Schema.annotations({ description: "Preview ID returned by StartPreview or ListPreviews." }),
  ),
  path: Schema.optionalWith(
    Schema.String.pipe(
      Schema.maxLength(2048),
      Schema.annotations({
        description: 'Path and query to open on the preview, starting with "/". Defaults to "/".',
      }),
    ),
    { default: () => "/" },
  ),
  origin: Schema.optionalWith(
    Schema.Literal("loopback", "public").pipe(
      Schema.annotations({
        description:
          "loopback (default) opens http://127.0.0.1:<port>. public opens the preview's public hostname inside the sandbox, for apps that need it for auth callbacks, absolute URLs, or secure cookies.",
      }),
    ),
    { default: () => "loopback" as const },
  ),
};

export const BrowserSnapshotParameters = {
  ref: Schema.optional(
    BrowserRef.annotations({
      description: "Limit the snapshot to the subtree of this ref. Omit for the whole page.",
    }),
  ),
  depth: Schema.optional(
    Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({
        description: "Maximum tree depth to include, 1 to 50. Omit for the full depth.",
      }),
    ),
  ),
};

export const BrowserFindParameters = {
  text: Schema.String.pipe(
    Schema.minLength(1),
    Schema.maxLength(500),
    Schema.annotations({
      description: "Text or regular expression to find in a fresh full snapshot of the page.",
    }),
  ),
  match: Schema.optionalWith(
    Schema.Literal("text", "regex").pipe(
      Schema.annotations({
        description:
          "text (default) matches case-insensitive substrings; regex treats text as a JavaScript regular expression.",
      }),
    ),
    { default: () => "text" as const },
  ),
};
