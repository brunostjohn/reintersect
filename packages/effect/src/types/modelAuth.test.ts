import { describe, expect, it } from "@effect/vitest";
import { CredentialOwner, credentialOwnerWhere } from "#types/modelAuth";

describe("credentialOwnerWhere", () => {
  it("scopes a member's credentials by their user id alone", () => {
    expect(credentialOwnerWhere(CredentialOwner.User({ userId: "usr_1" }))).toStrictEqual({
      userId: "usr_1",
    });
  });

  it("scopes a workspace's credentials by its organization id alone", () => {
    expect(
      credentialOwnerWhere(CredentialOwner.Workspace({ organizationId: "org_1" })),
    ).toStrictEqual({ organizationId: "org_1" });
  });
});
