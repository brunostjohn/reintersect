import { describe, expect, it } from "@effect/vitest";
import { clipMrkdwn, escapeMrkdwn, mrkdwnLink } from "./index.ts";

describe("escapeMrkdwn", () => {
  it("escapes the three mrkdwn control characters and nothing else", () => {
    expect(escapeMrkdwn("*Q3* <plan> & _notes_ | done")).toBe(
      "*Q3* &lt;plan&gt; &amp; _notes_ | done",
    );
  });
});

describe("mrkdwnLink", () => {
  it("links a label to a URL", () => {
    expect(mrkdwnLink("https://app.test/c/k/p#decision", "View the decision")).toBe(
      "<https://app.test/c/k/p#decision|View the decision>",
    );
  });

  it("keeps a URL or label from closing or splitting the link early", () => {
    expect(mrkdwnLink("https://app.test/v?a=1&b=<2>|3", "Q3 <plan> & notes")).toBe(
      "<https://app.test/v?a=1&amp;b=&lt;2&gt;%7C3|Q3 &lt;plan&gt; &amp; notes>",
    );
  });
});

describe("clipMrkdwn", () => {
  it("clips the escaped text to the limit without splitting an entity", () => {
    const clipped = clipMrkdwn("&".repeat(700), 600);

    expect(clipped.length).toBeLessThanOrEqual(600);
    expect(clipped).toBe(`${"&amp;".repeat(119)}…`);
  });

  it("keeps escaped text that already fits", () => {
    expect(clipMrkdwn("Q3 <plan> & notes", 600)).toBe("Q3 &lt;plan&gt; &amp; notes");
  });
});
