import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeMeilisearchImpact,
  formatMeilisearchImpactComment,
} from "./meilisearch-impact-analysis.mjs";

const definitionSource = (definitions) => JSON.stringify(definitions);

const restEmbedder = ({ inputType, model }) => ({
  dimensions: 1024,
  request: { input: ["{{text}}", "{{..}}"], input_type: inputType, model },
  response: { data: [{ embedding: "{{embedding}}" }, "{{..}}"] },
  source: "rest",
  url: "https://api.voyageai.com/v1/embeddings",
});

const makeDefinition = ({
  displayedAttributes = ["id", "title"],
  documentTemplate = "{{doc.title}}",
  embedderName = "posts-text",
  model = "voyage-4-large",
} = {}) => ({
  embedder: {
    name: embedderName,
    settings: {
      indexingEmbedder: {
        ...restEmbedder({ inputType: "document", model }),
        documentTemplate,
      },
      searchEmbedder: restEmbedder({ inputType: "query", model: "voyage-4-lite" }),
      source: "composite",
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
        searchEmbedder: definition.embedder.settings.searchEmbedder,
        indexingEmbedder: definition.embedder.settings.indexingEmbedder,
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
    headSource: definitionSource([makeDefinition({ model: "voyage-4" })]),
  });
  assert.equal(impact.reembeds, true);
  assert.equal(impact.breaking, false);
  assert.match(
    formatMeilisearchImpactComment(impact),
    /🟡 \*\*Full document re-embedding required\*\*/u,
  );
  assert.match(formatMeilisearchImpactComment(impact), /## Changes detected/u);
  assert.match(impact.changes[0]?.detail, /indexingEmbedder/u);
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
    headSource: definitionSource([makeDefinition({ embedderName: "posts-text-v2" })]),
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
  assert.match(impact.changes[0]?.detail, /indexingEmbedder/u);
});

test("multimodal fragment changes warn about a full re-embedding", () => {
  const withFragments = (text) => ({
    ...makeDefinition(),
    embedder: {
      name: "assets-multimodal",
      settings: {
        ...restEmbedder({ inputType: "document", model: "voyage-multimodal-3.5" }),
        indexingFragments: { text: { value: { content: [{ text, type: "text" }] } } },
      },
    },
    name: "assets",
  });
  const impact = analyzeMeilisearchImpact({
    baseSource: definitionSource([withFragments("{{doc.fileName}}")]),
    headSource: definitionSource([withFragments("{{doc.embeddingText}}")]),
  });
  assert.equal(impact.reembeds, true);
  assert.match(
    impact.changes[0]?.detail,
    /assets: embedder settings changed \(indexingFragments\)/u,
  );
});

test("a document builder missing at both revisions produces no warning", () => {
  const source = definitionSource([makeDefinition()]);
  assert.equal(
    analyzeMeilisearchImpact({
      baseDocumentBuilderSources: { assets: undefined },
      baseSource: source,
      headDocumentBuilderSources: { assets: undefined },
      headSource: source,
    }).changed,
    false,
  );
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
