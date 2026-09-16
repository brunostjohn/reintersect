import { describe, expect, it } from "vitest";
import { previewContinuation, previewLink } from "$lib/components/agents/previewLink";

describe("coding preview links", () => {
  it("limits deployed links to the current environment", () => {
    const dashboard = new URL("https://app.reintersect.com");

    expect(previewLink("3000-app-team-abc123.previews.reintersect.com", dashboard)).toBe(
      "https://3000-app-team-abc123.previews.reintersect.com",
    );
    expect(
      previewLink("3000-app-team-abc123.staging.previews.corp.reintersect.com", dashboard),
    ).toBeUndefined();
    expect(previewLink("attacker.example", dashboard)).toBeUndefined();
  });

  it("retains the owning stack's port and rejects another worktree", () => {
    const dashboard = new URL("https://dashboard.feature-a1b2c3.reintersect.local:1355");

    expect(
      previewLink("3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local", dashboard),
    ).toBe("https://3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local:1355");
    expect(
      previewLink("3000-app-team-abc123.previews.other-d4e5f6.reintersect.local", dashboard),
    ).toBeUndefined();
  });
});

describe("preview login continuation", () => {
  it("preserves the deep link of a preview that belongs to this dashboard", () => {
    const preview = "https://3000-app-team-abc123.previews.reintersect.com/path?q=1#fragment";

    expect(previewContinuation(preview, new URL("https://app.reintersect.com/auth"))).toBe(preview);
  });

  it("rejects anything that is not a preview of this dashboard", () => {
    const dashboard = new URL("https://app.reintersect.com/auth");

    expect(previewContinuation("javascript:alert(1)", dashboard)).toBeUndefined();
    expect(previewContinuation("https://attacker.example/x", dashboard)).toBeUndefined();
    expect(
      previewContinuation(
        "https://3000-app-team-abc123.staging.previews.corp.reintersect.com/",
        dashboard,
      ),
    ).toBeUndefined();
    expect(
      previewContinuation(
        "https://3000-app-team-abc123.previews.feature-a1b2c3.reintersect.local:9999/",
        new URL("https://dashboard.feature-a1b2c3.reintersect.local:1355/auth"),
      ),
    ).toBeUndefined();
    expect(previewContinuation(null, dashboard)).toBeUndefined();
  });
});
