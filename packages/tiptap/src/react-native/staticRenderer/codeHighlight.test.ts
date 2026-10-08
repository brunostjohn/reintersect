import { describe, expect, it } from "vitest";
import { highlightCode } from "./codeHighlight";

describe("highlightCode", () => {
  it("returns null for absent or unregistered languages", () => {
    expect(highlightCode("const a = 1;", null)).toBeNull();
    expect(highlightCode("const a = 1;", "not-a-language")).toBeNull();
  });

  it("is lossless over the source text", () => {
    const code = 'const greet = (name: string) => "hi " + name; // welcome\nreturn greet;';
    const spans = highlightCode(code, "typescript");
    expect(spans?.map((span) => span.text).join("")).toBe(code);
  });

  it("maps scopes to the dashboard hljs palette", () => {
    const spans = highlightCode('const n = 1; // one\nconst s = "x";', "typescript");
    const classOf = (text: string) => spans?.find((span) => span.text === text)?.className;

    expect(classOf("const")).toBe("text-red-700 dark:text-red-400");
    expect(classOf("1")).toBe("text-cyan-700 dark:text-cyan-400");
    expect(classOf("// one")).toBe("text-muted-foreground");
    expect(classOf('"x"')).toBe("text-blue-700 dark:text-blue-400");
  });

  it("resolves nested scopes such as function titles", () => {
    const spans = highlightCode("function greet() {}", "typescript");
    expect(spans?.find((span) => span.text === "greet")?.className).toBe(
      "text-purple-700 dark:text-purple-400",
    );
  });

  it("leaves unmapped tokens on the inherited colour", () => {
    const spans = highlightCode("const a = 1;", "typescript");
    expect(spans?.find((span) => span.text === "a")?.className).toBeUndefined();
  });
});
