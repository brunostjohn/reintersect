/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { rememberMermaid } from "@/components/agents/markdown/mermaidCache";
import { markdownHeight } from "./transcriptTextHeight";

const WIDTH = 343;

const heightWith = (text: string, code: string, height: number) => {
  rememberMermaid({ code, scheme: "light", svg: "<svg/>", height });

  return markdownHeight(text, WIDTH);
};

describe("markdownHeight Mermaid fences", () => {
  it.each([
    ["a plain fence", "Flow:\n\n```mermaid\ngraph TD\n  A-->B\n```\n\nAfter.", "graph TD\n  A-->B"],
    ["CRLF line breaks", "```mermaid\r\ngraph TD\r\n  A-->C\r\n```\r\n", "graph TD\n  A-->C"],
    [
      "an indented backtick fence",
      "  ```mermaid\n    graph TD\n   A-->D\n B-->E\n  ```",
      "  graph TD\n A-->D\n B-->E",
    ],
    [
      "a tilde fence with a longer close",
      "~~~ Mermaid \ngraph LR\n\tA-->F\n~~~~~\n",
      "graph LR\n\tA-->F",
    ],
    ["a fence left open at the end", "```mermaid\ngraph TD\nA-->G\n\n", "graph TD\nA-->G\n"],
    [
      "a close that is not a close",
      "```mermaid\ngraph TD\nA-->H\n``` not yet\n```\n",
      "graph TD\nA-->H\n``` not yet",
    ],
  ])("keys %s by the exact code marked 18 hands MermaidDiagram", (_name, text, code) => {
    const short = heightWith(text, code, 100);
    const tall = heightWith(text, code, 500);

    expect(tall - short).toBe(400);
  });

  it("treats a fence with words after mermaid as code, like the renderer", () => {
    const text = "```mermaid title\ngraph TD\nA-->I\n```";

    expect(heightWith(text, "graph TD\nA-->I", 100)).toBe(heightWith(text, "graph TD\nA-->I", 500));
  });
});
