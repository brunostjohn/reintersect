import type { TiptapContentType } from "#isomorphic/contentTypes.ts";
import { Array, Either, Schema } from "effect";
import { VisibleLabelSchema } from "#isomorphic/blockUi/attrs/text.ts";
import { IdentifierSchema, SummarySchema } from "#isomorphic/blockUi/attrs/vocabulary.ts";

export const INTEGRATION_BLOCK = "integrationBlock";

export const INTEGRATION_BLOCK_MIRROR_PREFIX = "mirror_";

const INTEGRATION_BLOCK_TITLE_MAX_LENGTH = 200;

export const isIntegrationBlockMirrorId = (blockId: string) =>
  blockId.startsWith(INTEGRATION_BLOCK_MIRROR_PREFIX);

export const INTEGRATION_BLOCK_CONTENT_TYPES: ReadonlySet<TiptapContentType> = new Set([
  "posts",
  "comments",
  "messages",
]);

export const IntegrationBlockTypeSchema = Schema.String.pipe(Schema.pattern(/^[a-z0-9-]{1,48}$/u));

export const IntegrationBlockAttrsSchema = Schema.Struct({
  blockId: IdentifierSchema,
  appId: IdentifierSchema,
  blockType: IntegrationBlockTypeSchema,
  title: VisibleLabelSchema(INTEGRATION_BLOCK_TITLE_MAX_LENGTH),
  summary: SummarySchema,
});

export type IntegrationBlockAttrs = typeof IntegrationBlockAttrsSchema.Type;

export const decodeIntegrationBlockAttrs = Schema.decodeUnknownEither(IntegrationBlockAttrsSchema);

export const integrationBlockLines = (attrs: unknown): ReadonlyArray<string> =>
  Either.match(decodeIntegrationBlockAttrs(attrs), {
    onLeft: () => [],
    onRight: ({ title, summary }) => Array.dedupe([title.trim(), summary.trim()]),
  });

export const integrationBlockText = (attrs: unknown) =>
  Array.join(integrationBlockLines(attrs), "\n");
