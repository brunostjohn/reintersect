const REEMBEDDING_SETTINGS = new Set([
  "dimensions",
  "documentTemplate",
  "documentTemplateMaxBytes",
  "headers",
  "indexingEmbedder",
  "indexingFragments",
  "model",
  "request",
  "response",
  "searchEmbedder",
  "searchFragments",
  "source",
  "url",
]);

const fail = (message) => {
  throw new Error(message);
};

const parseDefinitions = (source) => {
  try {
    const definitions = JSON.parse(source);
    if (!Array.isArray(definitions)) fail("Meilisearch index definitions must be a JSON array.");
    return definitions;
  } catch (error) {
    return fail(
      `Could not parse the Meilisearch index definitions JSON: ${
        error instanceof Error ? error.message : "unknown error"
      }`,
    );
  }
};

const canonicalizeJson = (value) => {
  if (Array.isArray(value)) return value.map(canonicalizeJson);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .toSorted()
        .map((key) => [key, canonicalizeJson(value[key])]),
    );
  }
  return value;
};

const equal = (left, right) =>
  JSON.stringify(canonicalizeJson(left)) === JSON.stringify(canonicalizeJson(right));

const changedKeys = (before = {}, after = {}) =>
  Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter(
    (key) => !equal(before[key], after[key]),
  );

const removedArrayValues = (before = {}, after = {}) =>
  changedKeys(before, after).flatMap((key) => {
    if (!(Array.isArray(before[key]) && Array.isArray(after[key]))) return [];
    return before[key]
      .filter((value) => !after[key].some((candidate) => equal(candidate, value)))
      .map((value) => `${key}: ${JSON.stringify(value)}`);
  });

const describeEmbedderChanges = ({ after, before, indexName }) => {
  const changes = [];
  const settingKeys = changedKeys(before.settings, after.settings);
  if (before.name !== after.name) {
    changes.push({
      breaking: true,
      detail: `${indexName}: embedder renamed \`${before.name}\` → \`${after.name}\``,
      reembeds: true,
    });
  }
  if (settingKeys.length > 0) {
    changes.push({
      breaking: false,
      detail: `${indexName}: embedder settings changed (${settingKeys.join(", ")})`,
      reembeds: settingKeys.some((key) => REEMBEDDING_SETTINGS.has(key)),
    });
  }
  return changes;
};

const describeDefinitionChanges = (beforeDefinitions, afterDefinitions) => {
  const beforeByName = new Map(
    beforeDefinitions.map((definition) => [definition.name, definition]),
  );
  const afterByName = new Map(afterDefinitions.map((definition) => [definition.name, definition]));
  const indexNames = new Set([...beforeByName.keys(), ...afterByName.keys()]);
  return Array.from(indexNames).flatMap((indexName) => {
    const before = beforeByName.get(indexName);
    const after = afterByName.get(indexName);
    if (before === undefined) {
      return [{ breaking: false, detail: `${indexName}: index definition added`, reembeds: false }];
    }
    if (after === undefined) {
      return [
        { breaking: true, detail: `${indexName}: index definition removed`, reembeds: false },
      ];
    }

    const settingKeys = changedKeys(before.settings, after.settings);
    const removedValues = removedArrayValues(before.settings, after.settings);
    const settingsChanges =
      settingKeys.length === 0
        ? []
        : [
            {
              breaking: removedValues.length > 0,
              detail: `${indexName}: index settings changed (${settingKeys.join(", ")})${
                removedValues.length === 0 ? "" : `; removed ${removedValues.join(", ")}`
              }`,
              reembeds: false,
            },
          ];
    return [
      ...settingsChanges,
      ...describeEmbedderChanges({ after: after.embedder, before: before.embedder, indexName }),
    ];
  });
};

const describeDocumentBuilderChanges = (beforeSources, afterSources) =>
  Array.from(new Set([...Object.keys(beforeSources), ...Object.keys(afterSources)])).flatMap(
    (indexName) =>
      beforeSources[indexName] === afterSources[indexName]
        ? []
        : [
            {
              breaking: true,
              detail: `${indexName}: indexed document builder changed; existing documents need a reindex`,
              reembeds: false,
            },
          ],
  );

export const analyzeMeilisearchImpact = ({
  baseDocumentBuilderSources = {},
  baseSource,
  headDocumentBuilderSources = {},
  headSource,
}) => {
  if (baseSource === undefined || headSource === undefined) {
    parseDefinitions(baseSource ?? headSource);
    return {
      breaking: true,
      changed: true,
      changes: [
        {
          breaking: true,
          detail:
            "Meilisearch index definitions manifest was added or removed; verify an expand-contract rollout and reindex",
          reembeds: true,
        },
      ],
      reembeds: true,
    };
  }
  const baseDefinitions = parseDefinitions(baseSource);
  const headDefinitions = parseDefinitions(headSource);
  const definitionChanged = !equal(baseDefinitions, headDefinitions);
  const documentBuilderChanges = describeDocumentBuilderChanges(
    baseDocumentBuilderSources,
    headDocumentBuilderSources,
  );
  if (!definitionChanged && documentBuilderChanges.length === 0) {
    return { breaking: false, changed: false, changes: [], reembeds: false };
  }

  const changes = definitionChanged
    ? describeDefinitionChanges(baseDefinitions, headDefinitions)
    : [];
  changes.push(...documentBuilderChanges);
  return {
    breaking: changes.some(({ breaking }) => breaking),
    changed: true,
    changes,
    reembeds: changes.some(({ reembeds }) => reembeds),
  };
};

export const formatMeilisearchImpactComment = (impact) => {
  const changeList = impact.changes.map(({ detail }) => `- ${detail}`).join("\n");
  return `# Meilisearch deployment impact

${impact.reembeds ? "🟡 **Full document re-embedding required** — confirm the cost and completion window." : "🟢 **No full document re-embedding required**"}

${impact.breaking ? "🔴 **Potentially breaking live change** — a release owner must confirm the rollout plan." : "🟢 **No potentially breaking live change detected**"}

## Changes detected

${changeList}`;
};
