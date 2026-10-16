import { describe, expect, it } from "@effect/vitest";
import { defineCommand } from "@reintersect/sdk/app";
import { effectFnFindings } from "#cli/checks/effectFn";
import { jsxBlockFindings } from "#cli/checks/jsxBlocks";
import { exportFindings, nameFindings } from "#cli/checks/names";
import { maskSource } from "#cli/checks/scan";
import { goodApp, Review } from "./fixtures";
import { checkedApp, checkInput, codes } from "./support";

const BLOCKS_FILE = {
  path: "src/blocks.tsx",
  text: [
    'import { defineBlock } from "@reintersect/sdk/app";',
    "export const Review = defineBlock({",
    '  type: "review",',
    "  props: z.object({ type: z.string() }),",
    "});",
    "export const Poll = defineBlock({",
    '  type: "poll",',
    "});",
  ].join("\n"),
};

const replyFile = (body: string) => ({
  path: "src/reply.tsx",
  text: [
    'import { Poll, Review } from "./blocks";',
    "export const reply = () => (",
    body,
    ");",
  ].join("\n"),
});

describe("reintersect check source scans", () => {
  it("keeps JSX text apostrophes from hiding the code after them", () => {
    const masked = maskSource('<Text>Don\'t ship</Text>\n<Poll question="Go?" />');

    expect(masked).toContain("<Poll");
    expect(masked).not.toContain("Go?");
  });

  it("accepts JSX blocks the app adds", () => {
    const findings = jsxBlockFindings(
      checkInput(goodApp, [BLOCKS_FILE, replyFile('  <Review title="Ship it" />')]),
    );

    expect(codes(findings)).toStrictEqual(["block-not-added"]);
  });

  it("reports JSX blocks the app never adds, with their location", () => {
    const findings = jsxBlockFindings(
      checkInput(goodApp, [BLOCKS_FILE, replyFile('  <Poll question="Ship it?" />')]),
    );

    expect(findings).toStrictEqual([
      expect.objectContaining({
        severity: "error",
        code: "jsx-block-unregistered",
        file: "src/reply.tsx",
        line: 3,
        column: 3,
        endLine: 3,
        endColumn: 7,
      }),
    ]);
    expect(findings[0]?.message).toContain('the block "poll"');
  });

  it("leaves blocks that only tests declare or render out of the scan", () => {
    const testBlock = {
      path: "src/__tests__/fixtures.tsx",
      text: 'export const Draft = defineBlock({ type: "draft" });\nexport const view = <Draft />;',
    };
    const findings = jsxBlockFindings(
      checkInput(goodApp, [
        BLOCKS_FILE,
        testBlock,
        { path: "src/reply.test.tsx", text: '<Poll question="Ship it?" />' },
        { path: "src/reply.spec.jsx", text: '<Poll question="Ship it?" />' },
      ]),
    );

    expect(codes(findings)).toStrictEqual(["block-not-added"]);
    expect(findings[0]?.message).toContain("Poll");
  });

  it("flags Effect.fn handlers and leaves generators alone", () => {
    const findings = effectFnFindings([
      {
        path: "src/actions.ts",
        text: [
          'export const good = defineAction("good", {}, function* (ctx) { return {}; });',
          'export const bad = defineAction("bad", {}, Effect.fn("bad")(function* (ctx) { return {}; }));',
          'const handler = Effect.fn("named")(function* (ctx) { return {}; });',
          'export const named = defineAction("named", {}, handler);',
          'export const route = defineRoute({ method: "GET", path: "/x", handler: Effect.fn(function* () {}) });',
          'const helper = Effect.fn("helper")(function* (id: string) { return id; });',
        ].join("\n"),
      },
    ]);

    expect(findings.map(({ line }) => line).sort()).toStrictEqual([2, 4, 5]);
    expect(codes(findings)).toStrictEqual([
      "effect-fn-handler",
      "effect-fn-handler",
      "effect-fn-handler",
    ]);
  });

  it("reports names that repeat where the runtime can't see them", () => {
    const spec = goodApp["~spec"];
    const [review] = spec.blocks;
    const approve = review === undefined ? undefined : Object.values(review.actions)[0];
    const ping = defineCommand("ping", { description: "Ping" }, () => undefined)["~spec"];
    const widened = {
      ...spec,
      commands: [ping, ping],
      blocks:
        review === undefined || approve === undefined
          ? []
          : [{ ...review, sections: ["details", "details"], actions: { approve, again: approve } }],
    };

    expect(codes(nameFindings(widened)).sort()).toStrictEqual([
      "action-name-duplicate",
      "command-duplicate",
      "section-duplicate",
    ]);
    expect(nameFindings(spec)).toStrictEqual([]);
  });

  it("warns about a default export", () => {
    expect(codes(exportFindings(checkedApp(goodApp, "default")))).toStrictEqual(["default-export"]);
    expect(exportFindings(checkedApp(goodApp))).toStrictEqual([]);
    expect(Review.type).toBe("review");
  });
});
