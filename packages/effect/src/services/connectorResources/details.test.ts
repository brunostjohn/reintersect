import { describe, expect, it } from "vitest";
import {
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
});
