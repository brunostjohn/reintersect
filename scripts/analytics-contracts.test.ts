import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { test } from "node:test";
import ts from "typescript";

const ROOT = resolve(import.meta.dirname, "..");
const REGISTRIES = [
  "apps/dashboard/src/lib/analytics/types.ts",
  "apps/mobile/lib/analytics.ts",
  "packages/effect/src/services/analytics/types.ts",
];
const RESERVED = new Set([
  "app_version",
  "environment",
  "surface",
  "product",
  "user_id",
  "member_id",
  "workspace_id",
  "circle_id",
]);
const program = ts.createProgram(
  REGISTRIES.map((file) => join(ROOT, file)),
  { noResolve: true },
);
const checker = program.getTypeChecker();
const registries = REGISTRIES.map((file) => {
  const source = program.getSourceFile(join(ROOT, file));
  assert.ok(source);
  const declaration = source.statements.find(
    (node) =>
      ts.isInterfaceDeclaration(node) &&
      /^(?:(Frontend|Backend)AnalyticsEventProperties|MobileAnalyticsEvents)$/.test(node.name.text),
  );
  assert.ok(declaration);
  return { file, events: checker.getTypeAtLocation(declaration).getProperties() };
});

const sourceFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (/^(node_modules|dist|build|generated.*|\..*)$/.test(entry.name)) return [];
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    if (!/\.(tsx?|svelte)$/.test(path) || /\.(test|spec|stories)\./.test(path)) return [];
    if (REGISTRIES.some((file) => path === join(ROOT, file))) return [];
    return [path];
  });

const parseSource = (path: string, text: string) =>
  ts.createSourceFile(
    path,
    path.endsWith(".svelte")
      ? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
          .map((match) => match[1])
          .join("\n")
      : text,
    ts.ScriptTarget.Latest,
    true,
  );

const sources = ["apps", "packages"]
  .flatMap((directory) => sourceFiles(join(ROOT, directory)))
  .map((path) => ({ path, source: parseSource(path, readFileSync(path, "utf8")) }));

test("Svelte ownership scanning retains module and instance scripts", () => {
  const source = parseSource(
    "Component.svelte",
    `<script module lang="ts">const shared = "module-source";</script>
     <script lang="ts">analytics.capture("instance-event", {});</script><p>Markup</p>`,
  );
  assert.equal(source.statements.length, 2);
  assert.ok(ts.isVariableStatement(source.statements[0]));
  assert.ok(ts.isExpressionStatement(source.statements[1]));
  assert.ok(source.text.includes('"instance-event"'));
});

test("native ownership scanning preserves calls inside JSX", () => {
  const source = parseSource(
    "Component.tsx",
    `const Component = () => <Button onPress={() => captureMobileEvent("native-event", {})} />;`,
  );
  const calls: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node)) calls.push(node.expression.getText(source));
    ts.forEachChild(node, visit);
  };
  visit(source);
  assert.deepEqual(calls, ["captureMobileEvent"]);
});

const captureReferences = sources.flatMap(({ path, source }) => {
  const names = [...readFileSync(path, "utf8").matchAll(/\.capture\(\s*["']([^"']+)["']/g)].map(
    (match) => match[1],
  );
  const visit = (node: ts.Node) => {
    if (
      ts.isCallExpression(node) &&
      /capture|record.*Event/i.test(node.expression.getText(source))
    ) {
      for (const argument of node.arguments) {
        const alternatives = ts.isConditionalExpression(argument)
          ? [argument.whenTrue, argument.whenFalse]
          : [argument];
        names.push(...alternatives.filter(ts.isStringLiteral).map((name) => name.text));
        if (ts.isObjectLiteralExpression(argument)) {
          for (const property of argument.properties) {
            if (
              ts.isPropertyAssignment(property) &&
              property.name.getText(source) === "event" &&
              ts.isStringLiteral(property.initializer)
            )
              names.push(property.initializer.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return names.map((name) => ({ name, path }));
});

const dynamicOwners: Record<string, { path: string; capture: string }> = {
  story_agent_segment_written: {
    path: "apps/background-jobs/src/stories/interactive/analytics.ts",
    capture: ".capture(event,",
  },
  story_steer_applied: {
    path: "apps/background-jobs/src/stories/interactive/analytics.ts",
    capture: ".capture(event,",
  },
  onboarding_step_viewed: {
    path: "apps/dashboard/src/lib/components/onboarding/useOnboardingFlow.svelte.ts",
    capture: "analytics.capture(event,",
  },
  onboarding_step_completed: {
    path: "apps/dashboard/src/lib/components/onboarding/useOnboardingFlow.svelte.ts",
    capture: "analytics.capture(event,",
  },
  onboarding_step_skipped: {
    path: "apps/dashboard/src/lib/components/onboarding/useOnboardingFlow.svelte.ts",
    capture: "analytics.capture(event,",
  },
  onboarding_back_clicked: {
    path: "apps/dashboard/src/lib/components/onboarding/useOnboardingFlow.svelte.ts",
    capture: "analytics.capture(event,",
  },
  onboarding_finish_later_clicked: {
    path: "apps/dashboard/src/lib/components/onboarding/useOnboardingFlow.svelte.ts",
    capture: "analytics.capture(event,",
  },
  trial_started: { path: "apps/backend/src/analytics/authHooks.ts", capture: ".capture(event," },
  subscription_created: {
    path: "apps/backend/src/analytics/authHooks.ts",
    capture: ".capture(event,",
  },
};

for (const { file, events } of registries) {
  test(`${file}: event properties cannot replace subject context`, () => {
    const collisions = events.flatMap((event) =>
      checker
        .getTypeOfSymbolAtLocation(event, event.valueDeclaration!)
        .getProperties()
        .filter((property) => RESERVED.has(property.name))
        .map((property) => `${event.name}.${property.name}`),
    );
    assert.deepEqual(collisions, []);
  });
  test(`${file}: every event has a concrete capture owner`, () => {
    const missing = events
      .filter((event) => {
        if (
          captureReferences.some(
            ({ name, path }) =>
              name === event.name &&
              (file !== "apps/mobile/lib/analytics.ts" ||
                path.startsWith(join(ROOT, "apps/mobile"))),
          )
        )
          return false;
        const owner = dynamicOwners[event.name];
        if (!owner) return true;
        const source = readFileSync(join(ROOT, owner.path), "utf8");
        return !(source.includes(`"${event.name}"`) && source.includes(owner.capture));
      })
      .map((event) => event.name);
    assert.deepEqual(missing, []);
  });
}

test("derived events are absent from the registry and retain their authoritative sources", () => {
  const replacements = [
    {
      removed: "agent_queued_message_delivered",
      source: "agent_turn_started",
      removalCondition: "Queued starts own delivery counts; queue_wait_ms owns latency.",
    },
    {
      removed: "agent_steer_delivered",
      source: "steer_injected",
      removalCondition: "Technical steering spans own this metric.",
    },
  ];
  for (const replacement of replacements) {
    assert.ok(
      !registries.some(({ events }) => events.some(({ name }) => name === replacement.removed)),
    );
    assert.ok(sources.some(({ source }) => source.text.includes(`"${replacement.source}"`)));
    assert.ok(replacement.removalCondition);
  }
});
