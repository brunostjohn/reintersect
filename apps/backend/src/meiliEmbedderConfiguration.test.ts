import { expect, test } from "vitest";
import { embedderSettingsMatch } from "#meiliEmbedderConfiguration";

const VOYAGE_RESPONSE = { data: [{ embedding: "{{embedding}}" }, "{{..}}"] };

const desiredText = {
  "posts-text": {
    source: "rest",
    url: "https://api.voyageai.com/v1/embeddings",
    request: {
      input: ["{{fragment}}", "{{..}}"],
      model: "voyage-4-large",
      output_dimension: 1024,
    },
    response: VOYAGE_RESPONSE,
    dimensions: 1024,
    indexingFragments: {
      text: { value: "Represent the document for retrieval: {{doc.content}}" },
    },
    searchFragments: {
      text: { value: "Represent the query for retrieving supporting documents: {{q}}" },
    },
  },
};

const serverText = {
  "posts-text": {
    ...desiredText["posts-text"],
    apiKey: "XXX...",
    headers: {},
    distribution: null,
    binaryQuantized: false,
  },
  "posts-openai": {
    source: "openAi",
    model: "text-embedding-3-large",
  },
};

const desiredMultimodal = {
  "assets-multimodal": {
    source: "rest",
    url: "https://api.voyageai.com/v1/multimodalembeddings",
    request: { inputs: ["{{fragment}}", "{{..}}"], model: "voyage-multimodal-3.5" },
    response: VOYAGE_RESPONSE,
    dimensions: 1024,
    indexingFragments: {
      text: { value: { content: [{ type: "text", text: "{{doc.fileName}}" }] } },
    },
    searchFragments: {
      text: { value: { content: [{ type: "text", text: "{{q}}" }] } },
    },
  },
};

test("matches a text fragment embedder while ignoring API keys and server defaults", () => {
  expect(embedderSettingsMatch(serverText, desiredText)).toBe(true);
});

test("matches a multimodal rest embedder with fragments", () => {
  expect(
    embedderSettingsMatch(
      {
        "assets-multimodal": {
          ...desiredMultimodal["assets-multimodal"],
          apiKey: "XXX...",
          headers: {},
          pooling: "useModel",
        },
      },
      desiredMultimodal,
    ),
  ).toBe(true);
});

test("detects a changed fragment", () => {
  expect(
    embedderSettingsMatch(
      {
        "assets-multimodal": {
          ...desiredMultimodal["assets-multimodal"],
          searchFragments: {},
        },
      },
      desiredMultimodal,
    ),
  ).toBe(false);
});

test("detects a changed text fragment", () => {
  expect(
    embedderSettingsMatch(
      {
        "posts-text": {
          ...serverText["posts-text"],
          indexingFragments: { text: { value: "{{doc.content}}" } },
        },
      },
      desiredText,
    ),
  ).toBe(false);
});

test("detects a nested model change", () => {
  expect(
    embedderSettingsMatch(
      {
        "posts-text": {
          ...serverText["posts-text"],
          request: { ...serverText["posts-text"].request, model: "voyage-4" },
        },
      },
      desiredText,
    ),
  ).toBe(false);
});

test("detects an array length change", () => {
  expect(
    embedderSettingsMatch(
      {
        "posts-text": {
          ...serverText["posts-text"],
          response: { data: [{ embedding: "{{embedding}}" }] },
        },
      },
      desiredText,
    ),
  ).toBe(false);
});

test("detects a missing desired embedder", () => {
  expect(embedderSettingsMatch({ "posts-openai": serverText["posts-openai"] }, desiredText)).toBe(
    false,
  );
});
