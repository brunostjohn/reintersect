import { m } from "@reintersect/copy/messages";
import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import ViewerDecision from "./ViewerDecision.svelte";
import { DECISION } from "./viewerStoryFixtures";

const renderBody = (variant?: "card" | "page") =>
  render(ViewerDecision, { props: { decision: DECISION, variant } }).body.replaceAll(
    /<!--[\s\S]*?-->/gu,
    "",
  );

describe("ViewerDecision on the server", () => {
  it("renders the page variant's title as the page heading, without the card chrome", () => {
    const body = renderBody("page");
    const [, titleId, title] = /<h1 id="([^"]+)"[^>]*>([\s\S]*?)<\/h1>/u.exec(body) ?? [];

    expect(title?.trim()).toBe(DECISION.title);
    expect(body).toContain(`aria-labelledby="${titleId}"`);
    expect(body).toMatch(
      new RegExp(`<p[^>]*>\\s*${m.connect_viewer_decision_title()}\\s*</p>`, "u"),
    );
    expect(body).toContain(DECISION.summary);
    expect(body).not.toMatch(/<h2[\s>]/u);
    expect(body).not.toContain("bg-card");
  });

  it("keeps the card variant labelled by its kicker, with no page heading", () => {
    const body = renderBody();

    expect(body).toMatch(
      new RegExp(`<h2[^>]*>\\s*${m.connect_viewer_decision_title()}\\s*</h2>`, "u"),
    );
    expect(body).not.toMatch(/<h1[\s>]/u);
    expect(body).toContain("bg-card");
  });
});
