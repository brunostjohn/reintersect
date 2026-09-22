import { describe, expect, it } from "vitest";
import {
  CONNECTOR_TOOL_NAMES,
  isConnectorToolName,
  publicConnectorToolName,
} from "./connectorTools";

describe("connector tools", () => {
  it("recognizes every public connector tool name", () => {
    expect(Object.values(CONNECTOR_TOOL_NAMES).every(isConnectorToolName)).toBe(true);
  });

  it("does not claim a first-party tool as a connector tool", () => {
    expect(isConnectorToolName("SearchReintersect")).toBe(false);
    expect(isConnectorToolName("TaskComplete")).toBe(false);
    expect(isConnectorToolName("COMPOSIO_SEARCH_TOOLS")).toBe(false);
    expect(isConnectorToolName("")).toBe(false);
  });

  it("maps a Composio slug to its public name and leaves unknown slugs alone", () => {
    expect(publicConnectorToolName("COMPOSIO_SEARCH_TOOLS")).toBe("SearchConnectorTools");
    expect(publicConnectorToolName("GMAIL_SEND_EMAIL")).toBe("GMAIL_SEND_EMAIL");
  });
});
