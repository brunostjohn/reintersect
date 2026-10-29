import assert from "node:assert/strict";
import { Schema } from "effect";
import { test } from "vitest";
import { EMBEDDER_NAME_BY_INDEX, MEILISEARCH_INDEX_DEFINITIONS } from "./meilisearch";
import { MeilisearchIndexDefinitionsSchema } from "./meilisearchManifest";

const STRICT_PARSE_OPTIONS = { onExcessProperty: "error" } as const;

test("the checked-in Meilisearch manifest passes Effect validation", () => {
  assert.deepEqual(
    MEILISEARCH_INDEX_DEFINITIONS.map(({ name }) => name),
    [
      "members",
      "circles",
      "posts",
      "comments",
      "decisions",
      "entities",
      "memories",
      "assets",
      "assetParts",
      "agentMessages",
      "agentConversations",
      "links",
      "importedMessages",
      "calls",
      "directMessages",
      "appObjects",
      "connectorTools",
      "stories",
    ],
  );
});

test("text indexes use a Voyage fragment embedder and assets and links a multimodal one", () => {
  assert.deepEqual(EMBEDDER_NAME_BY_INDEX, {
    members: "members-text",
    circles: "circles-text",
    posts: "posts-text",
    comments: "comments-text",
    decisions: "decisions-text",
    entities: "entities-text",
    memories: "memories-text",
    assets: "assets-multimodal",
    assetParts: "assetParts-text",
    agentMessages: "agentMessages-text",
    agentConversations: "agentConversations-text",
    links: "links-multimodal",
    importedMessages: "importedMessages-text",
    calls: "calls-text",
    directMessages: "directMessages-text",
    appObjects: "appObjects-text",
    connectorTools: "connectorTools-text",
    stories: "stories-text",
  });
  assert.deepEqual(
    MEILISEARCH_INDEX_DEFINITIONS.map(({ embedder }) => embedder.settings.source),
    [
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
      "rest",
    ],
  );

  for (const { embedder } of MEILISEARCH_INDEX_DEFINITIONS) {
    assert.ok(Object.hasOwn(embedder.settings.indexingFragments, "text"));
    assert.ok(Object.hasOwn(embedder.settings.searchFragments, "text"));
  }
});

test("the manifest rejects a composite embedder", () => {
  const invalidDefinitions = structuredClone(MEILISEARCH_INDEX_DEFINITIONS) as Array<unknown>;
  const [members] = MEILISEARCH_INDEX_DEFINITIONS;

  invalidDefinitions[0] = {
    ...members,
    embedder: {
      ...members.embedder,
      settings: {
        indexingEmbedder: members.embedder.settings,
        searchEmbedder: members.embedder.settings,
        source: "composite",
      },
    },
  };

  assert.throws(() =>
    Schema.decodeUnknownSync(
      MeilisearchIndexDefinitionsSchema,
      STRICT_PARSE_OPTIONS,
    )(invalidDefinitions),
  );
});

test("the manifest rejects a document template on a fragment embedder", () => {
  const invalidDefinitions = structuredClone(MEILISEARCH_INDEX_DEFINITIONS) as Array<unknown>;
  const [members] = MEILISEARCH_INDEX_DEFINITIONS;

  invalidDefinitions[0] = {
    ...members,
    embedder: {
      ...members.embedder,
      settings: { ...members.embedder.settings, documentTemplate: "{{doc.name}}" },
    },
  };

  assert.throws(() =>
    Schema.decodeUnknownSync(
      MeilisearchIndexDefinitionsSchema,
      STRICT_PARSE_OPTIONS,
    )(invalidDefinitions),
  );
});

test("the manifest rejects duplicate and missing index definitions", () => {
  const invalidDefinitions = structuredClone(MEILISEARCH_INDEX_DEFINITIONS) as Array<unknown>;
  invalidDefinitions[1] = invalidDefinitions[0];

  assert.throws(() =>
    Schema.decodeUnknownSync(
      MeilisearchIndexDefinitionsSchema,
      STRICT_PARSE_OPTIONS,
    )(invalidDefinitions),
  );
});

test("the manifest rejects unexpected settings", () => {
  const invalidDefinitions = structuredClone(MEILISEARCH_INDEX_DEFINITIONS) as Array<unknown>;
  invalidDefinitions[0] = {
    ...MEILISEARCH_INDEX_DEFINITIONS[0],
    unsupportedSetting: true,
  };

  assert.throws(() =>
    Schema.decodeUnknownSync(
      MeilisearchIndexDefinitionsSchema,
      STRICT_PARSE_OPTIONS,
    )(invalidDefinitions),
  );
});
