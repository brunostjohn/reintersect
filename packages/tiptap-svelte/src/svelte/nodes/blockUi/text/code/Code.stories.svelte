<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import BlockUiStoryHarness from "#svelte/nodes/blockUi/frame/BlockUiStoryHarness.svelte";
  import { block, header, line, node, text } from "#svelte/nodes/blockUi/frame/storyTree.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Text/Code",
    component: BlockUiStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const code = (language: string | null, source: string) =>
    node("uiProse", undefined, [node("codeBlock", { language }, [text(source)])]);

  const COMMAND = block(
    "Preview deploy command",
    header({ title: [text("Deploy a preview")] }),
    line("Run this from the app directory."),
    code("bash", "npx reintersect deploy --preview"),
  );

  const SOURCE = block(
    "Failing test output",
    header({ title: [text("2 tests failed")] }),
    code(
      "typescript",
      [
        'import { describe, expect, it } from "vitest";',
        'import { invoiceTotal } from "./ledger";',
        "",
        'describe("invoiceTotal", () => {',
        '  it("rounds each line before summing", () => {',
        "    expect(invoiceTotal([{ cents: 1999, quantity: 3 }])).toBe(5997);",
        "  });",
        "});",
      ].join("\n"),
    ),
  );

  const PLAIN = block(
    "Plain text output",
    code(null, "Deploy dpl_42 promoted to production in 4m 12s\n214 static files, 38 functions"),
  );

  const LONG_LINE = block(
    "Code with a long line",
    code(
      "json",
      '{"event":"invoice.finalized","id":"evt_01JB8Q4Z2K7W9X3M5N6P8R0T1V","data":{"invoice":"in_01JB8Q4Z2K7W9X3M5N6P8R0T1V","total":5997,"currency":"eur"}}',
    ),
  );
</script>

<Story name="Command" args={{ tree: COMMAND }} />
<Story name="Command, dark" args={{ tree: COMMAND }} parameters={DARK} />
<Story name="Highlighted source" args={{ tree: SOURCE }} />
<Story name="Plain text" args={{ tree: PLAIN }} />
<Story name="Long line, narrow" args={{ tree: LONG_LINE, width: "narrow" }} />
