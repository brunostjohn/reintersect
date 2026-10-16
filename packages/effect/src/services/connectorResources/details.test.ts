import { describe, expect, it } from "vitest";
import {
  ConnectorResourceIntegrationDetailsSchema,
  ConnectorResourceReintersectDetailsSchema,
  ConnectorResourceWebDetailsSchema,
} from "#schema/connectorResources";
import { withCarriedIdentifiers } from "./details";

describe("withCarriedIdentifiers", () => {
  it("passes web and Reintersect details through unchanged", () => {
    const web = ConnectorResourceWebDetailsSchema.make({
      webPageId: "web_page_2",
      host: "example.com",
      crawlStatus: "ready",
    });
    const reintersect = ConnectorResourceReintersectDetailsSchema.make({
      kind: "decision",
      decisionId: "decision_1",
    });

    expect(
      withCarriedIdentifiers(
        { _tag: "web", webPageId: "web_page_1", host: "example.com", crawlStatus: "pending" },
        web,
      ),
    ).toStrictEqual(web);
    expect(
      withCarriedIdentifiers(
        { _tag: "reintersect", kind: "decision", postId: "post_1" },
        reintersect,
      ),
    ).toStrictEqual(reintersect);
  });

  it("keeps an app reference's stored revision when a resolve brings none", () => {
    const stored = { _tag: "integration", version: 3, access: "granted", revision: 5 };
    const resolved = ConnectorResourceIntegrationDetailsSchema.make({
      version: 3,
      access: "granted",
      visibility: "public",
    });
    const pushed = ConnectorResourceIntegrationDetailsSchema.make({
      version: 3,
      access: "granted",
      revision: 6,
    });

    expect(withCarriedIdentifiers(stored, resolved)).toStrictEqual({ ...resolved, revision: 5 });
    expect(withCarriedIdentifiers(stored, pushed)).toStrictEqual(pushed);
    expect(withCarriedIdentifiers({ _tag: "integration" }, resolved)).toStrictEqual(resolved);
  });
});
