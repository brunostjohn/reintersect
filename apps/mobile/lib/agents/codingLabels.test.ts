/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { codingActivity, commandLabel } from "./codingLabels";

describe("coding labels", () => {
  it("cuts long commands at a word boundary", () => {
    const command = `pnpm test ${"--filter retry ".repeat(20)}`;
    const label = commandLabel(command);

    expect(label.length).toBeLessThanOrEqual(121);
    expect(label.endsWith("retry…") || label.endsWith("--filter…")).toBe(true);
    expect(commandLabel("  ls   -la ")).toBe("ls -la");
  });

  it("labels the preview and pull request tools added on the web", () => {
    expect(codingActivity({ type: "tool-ShowPreview", state: "output-available" })?.label).toBe(
      "Showed the preview.",
    );
    expect(
      codingActivity({
        type: "tool-MarkPullRequestReady",
        state: "output-available",
        output: { number: 42 },
      })?.label,
    ).toBe("Marked pull request #42 ready for review.");
    expect(codingActivity({ type: "tool-SearchReintersect", state: "output-available" })).toBe(
      undefined,
    );
  });
});
