/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { chainToolUsage, NO_TOOL_USAGE } from "./chainUsage";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/integrations"),
);

const metas = [
  { slug: "LINEAR_LIST_ISSUES", toolkitSlug: "linear", name: "Linear" },
  { slug: "LINEAR_CREATE_ISSUE", toolkitSlug: "linear", name: "Linear" },
  { slug: "GMAIL_SEND", toolkitSlug: "gmail", name: "Gmail" },
  { slug: "COMPOSIO_SEARCH_WEB", toolkitSlug: "composio_search", name: "Composio Search" },
];

describe("chainToolUsage", () => {
  it("names each connected app once and counts every call", () => {
    expect(
      chainToolUsage(
        ["LINEAR_LIST_ISSUES", "LINEAR_CREATE_ISSUE", "GMAIL_SEND", "COMPOSIO_SEARCH_WEB"],
        metas,
      ),
    ).toEqual({ usedApps: ["Linear", "Gmail"], totalCalls: 3, webSearchCalls: 1 });
  });

  it("leaves calls out until their metadata loads", () => {
    expect(chainToolUsage(["LINEAR_LIST_ISSUES"], [])).toEqual(NO_TOOL_USAGE);
  });
});
