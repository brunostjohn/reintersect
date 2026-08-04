import { expect, test } from "vitest";
import { embedderSettingsMatch } from "#meiliEmbedderConfiguration";

const desired = {
  "posts-openai": {
    documentTemplate: "{{doc.content}}",
    model: "text-embedding-3-large",
    source: "openAi",
  },
};

test("matches an unchanged embedder while ignoring its secret API key", () => {
  expect(
    embedderSettingsMatch(
      {
        "posts-openai": {
          apiKey: "stored-secret",
          dimensions: 3072,
          documentTemplate: "{{doc.content}}",
          documentTemplateMaxBytes: 400,
          model: "text-embedding-3-large",
          source: "openAi",
        },
      },
      desired,
    ),
  ).toBe(true);
});

test("detects a non-default embedder dimension", () => {
  expect(
    embedderSettingsMatch(
      { "posts-openai": { ...desired["posts-openai"], dimensions: 1024 } },
      desired,
    ),
  ).toBe(false);
});

test("detects a non-default document template limit", () => {
  expect(
    embedderSettingsMatch(
      { "posts-openai": { ...desired["posts-openai"], documentTemplateMaxBytes: 800 } },
      desired,
    ),
  ).toBe(false);
});

test("detects an explicit null default setting", () => {
  expect(
    embedderSettingsMatch(
      { "posts-openai": { ...desired["posts-openai"], dimensions: null } },
      desired,
    ),
  ).toBe(false);
});

test("detects an embedder model change", () => {
  expect(
    embedderSettingsMatch(
      { "posts-openai": { ...desired["posts-openai"], model: "text-embedding-3-small" } },
      desired,
    ),
  ).toBe(false);
});
