import { describe, expect, it } from "@effect/vitest";
import { actionToolKey, insertToolKey } from "./toolKeys";

describe("integration tool keys", () => {
  it("joins the app slug, block type and action into a provider-safe name", () => {
    expect(insertToolKey({ slug: "deploys", blockType: "go-no-go" })).toBe(
      "integration_insert_deploys_go-no-go",
    );
    expect(
      actionToolKey({ slug: "deploys", blockType: "deployment", action: "build.promote" }),
    ).toBe("integration_action_deploys_deployment_build_promote");
  });

  it("gives a member's dev install its own keys beside the workspace install's", () => {
    expect(insertToolKey({ slug: "deploys", blockType: "go-no-go", dev: true })).toBe(
      "integration_insert_deploys_go-no-go_dev",
    );
    expect(
      actionToolKey({ slug: "deploys", blockType: "deployment", action: "promote", dev: true }),
    ).toBe("integration_action_deploys_deployment_promote_dev");
  });

  it("keeps long names within 64 characters and distinct", () => {
    const options = {
      slug: "a-very-long-application-slug-name",
      blockType: "an-extremely-long-block-type-name",
    };
    const keys = [
      actionToolKey({ ...options, action: "promote" }),
      actionToolKey({ ...options, action: "rollback" }),
      actionToolKey({ ...options, action: "promote", dev: true }),
    ];

    expect(keys.every((key) => key.length <= 64)).toBe(true);
    expect(new Set(keys).size).toBe(3);
  });
});
