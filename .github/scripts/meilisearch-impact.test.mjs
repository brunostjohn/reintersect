import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeMeilisearchImpact,
  formatMeilisearchImpactComment,
} from "./meilisearch-impact-analysis.mjs";

const definitionSource = (definitions) => JSON.stringify(definitions);

const makeDefinition = ({
  displayedAttributes = ["id", "title"],
  documentTemplate = "{{doc.title}}",
  embedderName = "posts-openai",
  model = "text-embedding-3-small",
} = {}) => ({
  embedder: {
    name: embedderName,
    settings: {
      documentTemplate,
      model,
      source: "openAi",
    },
  },
  name: "posts",
  settings: { displayedAttributes },
});

test("unchanged definitions produce no warning", () => {
  const source = definitionSource([makeDefinition()]);
  assert.deepEqual(analyzeMeilisearchImpact({ baseSource: source, headSource: source }), {
    breaking: false,
    changed: false,
    changes: [],
    reembeds: false,
  });
});

test("JSON object key reordering produces no warning", () => {
  const definition = makeDefinition();
  const reorderedDefinition = {
    settings: definition.settings,
    name: definition.name,
    embedder: {
      settings: {
        source: definition.embedder.settings.source,
        model: definition.embedder.settings.model,
        documentTemplate: definition.embedder.settings.documentTemplate,
      },
      name: definition.embedder.name,
    },
  };
  assert.deepEqual(
    analyzeMeilisearchImpact({
      baseSource: definitionSource([definition]),
      headSource: definitionSource([reorderedDefinition]),
    }),
    { breaking: false, changed: false, changes: [], reembeds: false },
  );
});

test("introducing the JSON manifest warns conservatively", () => {
  const impact = analyzeMeilisearchImpact({
    baseSource: undefined,
    headSource: definitionSource([makeDefinition()]),
  });
  assert.equal(impact.breaking, true);
  assert.equal(impact.reembeds, true);
  assert.match(impact.changes[0]?.detail, /manifest was added/u);
});

test("model changes warn about a full re-embedding", () => {
  const impact = analyzeMeilisearchImpact({
    baseSource: definitionSource([makeDefinition()]),
    headSource: definitionSource([makeDefinition({ model: "text-embedding-3-large" })]),
  });
  assert.equal(impact.reembeds, true);
  assert.equal(impact.breaking, false);
  assert.match(
    formatMeilisearchImpactComment(impact),
    /🟡 \*\*Full OpenAI document re-embedding required\*\*/u,
  );
  assert.match(formatMeilisearchImpactComment(impact), /## Changes detected/u);
  assert.match(impact.changes[0]?.detail, /model/u);
});

test("removed index settings values are potentially breaking without re-embedding", () => {
  const impact = analyzeMeilisearchImpact({
    baseSource: definitionSource([makeDefinition()]),
    headSource: definitionSource([makeDefinition({ displayedAttributes: ["id"] })]),
  });
  assert.equal(impact.reembeds, false);
  assert.equal(impact.breaking, true);
  assert.match(impact.changes[0]?.detail, /index settings changed/u);
});

test("embedder renames are both breaking and re-embedding changes", () => {
  const impact = analyzeMeilisearchImpact({
    baseSource: definitionSource([makeDefinition()]),
    headSource: definitionSource([makeDefinition({ embedderName: "posts-openai-v2" })]),
  });
  assert.equal(impact.reembeds, true);
  assert.equal(impact.breaking, true);
});

test("document builder changes warn that existing documents need a reindex", () => {
  const source = definitionSource([makeDefinition()]);
  const impact = analyzeMeilisearchImpact({
    baseDocumentBuilderSources: { posts: "return { title: post.title };" },
    baseSource: source,
    headDocumentBuilderSources: { posts: "return { title: post.aiGeneratedTitle };" },
    headSource: source,
  });
  assert.equal(impact.reembeds, false);
  assert.equal(impact.breaking, true);
  assert.match(impact.changes[0]?.detail, /posts: indexed document builder changed/u);
});

test("URL document templates are analyzed as JSON", () => {
  const impact = analyzeMeilisearchImpact({
    baseSource: definitionSource([
      makeDefinition({ documentTemplate: "https://example.test/{{doc.title}}" }),
    ]),
    headSource: definitionSource([
      makeDefinition({ documentTemplate: "https://example.test/{{doc.name}}" }),
    ]),
  });
  assert.equal(impact.reembeds, true);
  assert.match(impact.changes[0]?.detail, /documentTemplate/u);
});

test("invalid JSON fails instead of executing source", () => {
  assert.throws(
    () =>
      analyzeMeilisearchImpact({
        baseSource: definitionSource([makeDefinition()]),
        headSource: "[process.exit(1)]",
      }),
    /Could not parse/u,
  );
});
