import type { AnyApp } from "@reintersect/sdk/app";
import { describe, expect, it } from "@effect/vitest";
import { createReintersectApp, defineBlock } from "@reintersect/sdk/app";
import { Block, Metric, Metrics, Person, Text } from "@reintersect/sdk/components";
import { Effect } from "effect";
import { z } from "zod";
import { settleFindings } from "#cli/checks/findings";
import { renderBlocks } from "#cli/checks/render";
import { treeFindings } from "#cli/checks/trees";
import { Borrower, Crashing, goodApp, Iconic, Nesting, Review, Scheduler } from "./fixtures";
import { codes, withHostValidator } from "./support";

const renderAndCheck = (app: AnyApp) =>
  Effect.gen(function* () {
    const { findings, rendered } = yield* renderBlocks(app["~spec"], {});
    const trees = yield* treeFindings(app["~spec"], rendered);

    return { findings: settleFindings([...findings, ...trees]), rendered };
  });

const appWith = (name: string) => createReintersectApp({ name, slug: name });

const Rates = defineBlock({
  type: "rates",
  props: z.object({ title: z.string() }),
  state: z.object({}),
  initialState: {},
}).render((props) => (
  <Block summary={props.title}>
    <Metrics>
      <Metric label="Error rate" value={8} format="percent" />
    </Metrics>
  </Block>
));

const Assigned = defineBlock({
  type: "assigned",
  props: z.object({ title: z.string(), ownerName: z.string(), ownerId: z.string() }),
  state: z.object({}),
  initialState: {},
}).render((props) => (
  <Block summary={props.title}>
    <Text>
      Assigned to <Person name={props.ownerName} memberId={props.ownerId} />
    </Text>
  </Block>
));

describe("reintersect check rendering", () => {
  it.effect("renders a well-formed block with minimal and full sample props", () =>
    Effect.gen(function* () {
      const { findings, rendered } = yield* renderAndCheck(goodApp).pipe(withHostValidator);

      expect(findings).toStrictEqual([]);
      expect(rendered.map(({ mode }) => mode)).toStrictEqual(["minimal", "full"]);
    }),
  );

  it.effect("reports a view that crashes on the props its schema allows", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(appWith("crashing").addBlock(Crashing)).pipe(
        withHostValidator,
      );

      expect(codes(findings)).toStrictEqual(["block-render-failed"]);
      expect(findings[0]?.message).toContain("only its required props");
      expect(findings[0]?.message).toContain("toUpperCase");
    }),
  );

  it.effect("rejects blocks rendered inside a block at runtime", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(
        appWith("nesting").addBlock(Review).addBlock(Nesting),
      ).pipe(withHostValidator);

      expect(codes(findings)).toContain("block-render-failed");
      expect(findings.find(({ code }) => code === "block-render-failed")?.message).toContain(
        "inside a block",
      );
    }),
  );

  it.effect("checks form fields against the action input schema", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(appWith("scheduler").addBlock(Scheduler)).pipe(
        withHostValidator,
      );

      expect([...new Set(codes(findings))].sort()).toStrictEqual([
        "form-field-format",
        "form-field-missing",
      ]);
      expect(findings.find(({ code }) => code === "form-field-missing")?.message).toContain(
        '"notify"',
      );
    }),
  );

  it.effect("flags section handles a block doesn't declare", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(
        appWith("borrowing").addBlock(Review).addBlock(Borrower),
      ).pipe(withHostValidator);

      expect(codes(findings)).toStrictEqual(["section-handle-foreign"]);
      expect(findings[0]?.message).toContain('from block "review"');
    }),
  );

  it.effect("samples ids that a member reference accepts", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(appWith("assigned").addBlock(Assigned));

      expect(findings).toStrictEqual([]);
    }),
  );

  it.effect("warns about a percent written as a whole number", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(appWith("rates").addBlock(Rates));

      expect(findings).toMatchObject([{ code: "block-tree-warning", severity: "warning" }]);
      expect(findings[0]?.message).toContain("This percent is 800%");
    }),
  );

  it.effect(
    "reports an unknown icon once with the SDK rules when no host validator is available",
    () =>
      Effect.gen(function* () {
        const { findings } = yield* renderAndCheck(appWith("iconic").addBlock(Iconic));

        expect(codes(findings)).toStrictEqual(["icon-unknown"]);
        expect(findings[0]?.message).toContain("sparkles-galore");
      }),
  );

  it.effect("reports an unknown icon once when the host validator checks the trees", () =>
    Effect.gen(function* () {
      const { findings } = yield* renderAndCheck(appWith("iconic").addBlock(Iconic)).pipe(
        withHostValidator,
      );

      expect(codes(findings)).toStrictEqual(["icon-unknown"]);
      expect(findings[0]?.message).toContain("sparkles-galore");
    }),
  );
});
