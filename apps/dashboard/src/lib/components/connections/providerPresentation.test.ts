import { describe, expect, it } from "vitest";
import {
  internalToolkitSlug,
  presentConnectionReason,
  presentToolkit,
  presentToolkitSummary,
} from "./providerPresentation";

describe("presentToolkit", () => {
  it.each([
    { slug: "composio_search", name: "Search" },
    { slug: "search", name: "Composio Search" },
    { slug: "web_search", name: "Web search" },
  ])("presents $slug as web search", (toolkit) => {
    expect(presentToolkit(toolkit)).toEqual({ kind: "webSearch", name: "Web search" });
  });

  it("preserves connected app names", () => {
    expect(presentToolkit({ slug: "linear", name: "Linear" })).toEqual({
      kind: "connectedApp",
      name: "Linear",
    });
  });

  it("translates the public web-search slug for provider calls", () => {
    expect(internalToolkitSlug("web_search")).toBe("composio_search");
  });

  it("preserves toolkit metadata while replacing its rendered name", () => {
    expect(
      presentToolkitSummary({
        slug: "composio_search",
        name: "Composio Search",
        description: "Search with Composio",
        icon: "search",
      }),
    ).toEqual({
      slug: "composio_search",
      name: "Web search",
      description: "Search the web for current information and sources.",
      icon: "search",
    });
  });

  it("removes the provider vendor from connection reasons", () => {
    expect(presentConnectionReason("Composio authorization expired")).toBe("authorization expired");
    expect(presentConnectionReason("Composio connection failed")).toBe("connection failed");
    expect(presentConnectionReason("Composio request failed")).toBe("the connector request failed");
    expect(presentConnectionReason(null)).toBeNull();
  });
});
