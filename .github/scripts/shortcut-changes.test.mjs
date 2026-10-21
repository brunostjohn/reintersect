import assert from "node:assert/strict";
import test from "node:test";
import {
  analyzeShortcutChanges,
  isShortcutLine,
  isWatchedPath,
  parseShortcutDiff,
  renderShortcutSummary,
} from "./shortcut-changes.mjs";
import {
  renderShortcutClearedComment,
  renderShortcutComment,
  SHORTCUT_COMMENT_MARKER,
  syncShortcutNotice,
} from "./shortcut-changes-notify.mjs";

const BASE_SHA = "a".repeat(40);
const HEAD_SHA = "b".repeat(40);

test("recognises the ways the dashboard registers and shows shortcuts", () => {
  for (const line of [
    '  createHotkey("Mod+K", open, paletteHotkeyOptions);',
    "  createHotkey(",
    '  const editLastHotkey = createHotkeyAttachment("ArrowUp", handleEdit);',
    '  const editHotkeys = createHotkeysAttachment([{ hotkey: "Escape", callback: cancel }]);',
    '    "Shift+N",',
    '  const MOVE_SHORTCUTS = "Alt+ArrowUp Alt+ArrowDown";',
    '                aria-keyshortcuts="Meta+K Control+K"',
    "        aria-keyshortcuts={dnd === undefined ? undefined : MOVE_SHORTCUTS}",
    '      <Shortcut ctrl keys="`" />',
    "            <Shortcut",
    '        shortcut: "Mod+,",',
    '    shortcut: { ctrl: true, shift: true, keys: "`" },',
    '      >{formatForDisplay("Mod+Enter")}</Command.Shortcut',
    '    if (event.key !== "/" || typing || event.metaKey || event.ctrlKey) return;',
    '  { label: "Quit", accelerator: "CmdOrCtrl+Q" },',
    '    .keyboardShortcut("k", modifiers: .command)',
  ]) {
    assert.equal(isShortcutLine(line), true, line);
  }
});

test("ignores imports, analytics labels, prose and named-key handlers", () => {
  for (const line of [
    '  import { createHotkey, formatForDisplay } from "@tanstack/svelte-hotkeys";',
    '  import Shortcut from "$lib/components/Shortcut.svelte";',
    '      entrypoint: "keyboard_shortcut",',
    '  | "app_shortcut"',
    '  const openedFromShortcut = entrypoint === "app_shortcut";',
    "            onShortcut={session.onShortcut}",
    "  shortcut?: string;",
    "    {#if result.shortcut}",
    "  // i18n-ignore: aria-keyshortcuts takes key names, not copy",
    '    if (event.key === "Escape") close();',
    '    if (event.key === "Enter" && !event.shiftKey) send();',
    '    if (event.key !== "Enter" && event.key !== " ") return;',
    '  const hint = "Press Mod+Enter to send";',
    "    addKeyboardShortcuts() {",
    "              shortcuts: [",
    "  const apiKeys = await listApiKeys();",
  ]) {
    assert.equal(isShortcutLine(line), false, line);
  }
});

test("watches product source and skips tests, stories, fixtures, docs and CI", () => {
  for (const path of [
    "apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte",
    "apps/dashboard/src/lib/components/palette/paletteActions.svelte.ts",
    "apps/desktop/src/menu.ts",
    "apps/mobile/modules/keys/ios/Shortcuts.swift",
    "packages/ui/src/lib/components/ui/command/command-shortcut.svelte",
  ]) {
    assert.equal(isWatchedPath(path), true, path);
  }
  for (const path of [
    "apps/dashboard/src/lib/components/palette/CommandPalette.stories.svelte",
    "apps/dashboard/src/lib/components/palette/storyFixtures.ts",
    "apps/dashboard/src/lib/components/palette/ReplyRow.svelte.test.ts",
    "apps/dashboard/e2e/authenticated/palette/agentChats.spec.ts",
    "apps/dashboard/src/lib/__fixtures__/hotkeys.ts",
    "packages/ui/src/lib/__snapshots__/shortcut.snap",
    ".github/scripts/shortcut-changes.mjs",
    ".agents/skills/better-accessibility/focus-and-keyboard.md",
    "docs/shortcuts.md",
    "apps/dashboard/README.md",
    "pnpm-lock.yaml",
  ]) {
    assert.equal(isWatchedPath(path), false, path);
  }
});

const DIFF = `diff --git a/apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte b/apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte
index 1111111..2222222 100644
--- a/apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte
+++ b/apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte
@@ -24,0 +25,2 @@
+  createHotkey("Mod+,", () => void goto(resolve("/settings")), startupHotkeyOptions);
+
@@ -36,8 +38,0 @@
-  createHotkey(
-    "Shift+N",
-    () => {
-      composerState.openFrom({
-        entrypoint: "keyboard_shortcut",
-      });
-    },
-  );
diff --git a/apps/dashboard/src/lib/components/palette/storyFixtures.ts b/apps/dashboard/src/lib/components/palette/storyFixtures.ts
index 3333333..4444444 100644
--- a/apps/dashboard/src/lib/components/palette/storyFixtures.ts
+++ b/apps/dashboard/src/lib/components/palette/storyFixtures.ts
@@ -10 +10 @@
-  shortcut: "Shift+N",
+  shortcut: "Mod+,",
diff --git a/apps/dashboard/src/lib/components/composer/composerState.svelte.ts b/apps/dashboard/src/lib/components/composer/composerState.svelte.ts
index 5555555..6666666 100644
--- a/apps/dashboard/src/lib/components/composer/composerState.svelte.ts
+++ b/apps/dashboard/src/lib/components/composer/composerState.svelte.ts
@@ -40,2 +40 @@
-      const openedFromShortcut =
-        entrypoint === "app_shortcut" || entrypoint === "keyboard_shortcut";
+      const openedFromShortcut = entrypoint === "app_shortcut";
diff --git a/apps/dashboard/src/lib/components/dms/DmEditHotkeys.svelte b/apps/dashboard/src/lib/components/dms/DmEditHotkeys.svelte
deleted file mode 100644
index 7777777..0000000
--- a/apps/dashboard/src/lib/components/dms/DmEditHotkeys.svelte
+++ /dev/null
@@ -1,3 +0,0 @@
-  import { createHotkeysAttachment } from "@tanstack/svelte-hotkeys";
-  const editHotkeys = createHotkeysAttachment([{ hotkey: "Escape", callback: handleCancel }]);
-  export { editHotkeys };
\\ No newline at end of file
`;

test("keeps only shortcut lines from watched files, in diff order", () => {
  assert.deepEqual(parseShortcutDiff(DIFF), [
    {
      path: "apps/dashboard/src/lib/components/startup/AppStartupInteractions.svelte",
      added: [
        '  createHotkey("Mod+,", () => void goto(resolve("/settings")), startupHotkeyOptions);',
      ],
      removed: ["  createHotkey(", '    "Shift+N",'],
    },
    {
      path: "apps/dashboard/src/lib/components/dms/DmEditHotkeys.svelte",
      added: [],
      removed: [
        '  const editHotkeys = createHotkeysAttachment([{ hotkey: "Escape", callback: handleCancel }]);',
      ],
    },
  ]);
});

test("an empty diff means nothing changed", () => {
  assert.deepEqual(parseShortcutDiff(""), []);
});

test("asks git for a merge-base diff with the prefilter and path exclusions", () => {
  const calls = [];
  const run = ({ command, args }) => {
    calls.push([command, ...args]);
    return args[0] === "diff" ? DIFF : "";
  };
  const analysis = analyzeShortcutChanges({ baseSha: BASE_SHA, headSha: HEAD_SHA, run });
  assert.equal(analysis.changed, true);
  assert.equal(analysis.files.length, 2);
  const diffCall = calls.find(([, subcommand]) => subcommand === "diff");
  assert.ok(diffCall.includes(`${BASE_SHA}...${HEAD_SHA}`));
  assert.ok(diffCall.includes("--unified=0"));
  assert.ok(diffCall.some((arg) => arg.startsWith("-G") && arg.includes("createHotkey")));
  assert.ok(diffCall.includes(":(exclude).github/**"));
  assert.ok(diffCall.includes(":(exclude)**/e2e/**"));
});

test("rejects shortened or null SHAs", () => {
  assert.throws(
    () => analyzeShortcutChanges({ baseSha: "abc123", headSha: HEAD_SHA, run: () => "" }),
    /base SHA must be a non-zero full Git commit SHA/u,
  );
});

test("renders one diff block per file and caps long summaries", () => {
  const summary = renderShortcutSummary({ files: parseShortcutDiff(DIFF) });
  assert.match(
    summary,
    /^\*\*`apps\/dashboard\/src\/lib\/components\/startup\/AppStartupInteractions\.svelte`\*\*\n\n```diff\n- {2}createHotkey\(\n- {4}"Shift\+N",\n\+ {2}createHotkey\("Mod\+,"/u,
  );
  assert.doesNotMatch(summary, /storyFixtures|composerState/u);
  assert.equal(renderShortcutSummary({ files: [] }), "No keyboard shortcut definitions changed.");

  const files = Array.from({ length: 23 }, (_file, index) => ({
    path: `apps/dashboard/src/file-${index}.svelte`,
    added: Array.from({ length: 30 }, (_line, line) => `  createHotkey("Mod+${line}", run);`),
    removed: [],
  }));
  const capped = renderShortcutSummary({ files });
  assert.match(capped, /… 6 more lines/u);
  assert.match(capped, /… and 3 more files with shortcut changes\.$/u);
  assert.doesNotMatch(capped, /file-20\.svelte/u);
});

const fakeGithub = ({ comments = [], failLabelCreate = false } = {}) => {
  const calls = [];
  const record = (name) => (params) => {
    calls.push([name, params]);
    if (name === "createLabel" && failLabelCreate) {
      return Promise.reject(Object.assign(new Error("Validation Failed"), { status: 422 }));
    }
    return Promise.resolve({ data: {} });
  };
  return {
    calls,
    github: {
      paginate: () => Promise.resolve(comments),
      rest: {
        issues: {
          listComments: "listComments",
          createLabel: record("createLabel"),
          addLabels: record("addLabels"),
          removeLabel: record("removeLabel"),
          createComment: record("createComment"),
          updateComment: record("updateComment"),
        },
      },
    },
  };
};

const noticeInput = (overrides) => ({
  owner: "reintersect",
  repo: "reintersect",
  pullNumber: 42,
  pullLabels: [],
  changed: true,
  label: "shortcuts",
  watchers: "@fabiabecaus",
  summary: '**`a.svelte`**\n\n```diff\n+  createHotkey("Mod+K", open);\n```\n',
  ...overrides,
});

test("first shortcut change labels the pull request and posts the mention once", async () => {
  const { github, calls } = fakeGithub({ failLabelCreate: true });
  const result = await syncShortcutNotice({ github, ...noticeInput({}) });
  assert.deepEqual(result, { action: "notified" });
  assert.deepEqual(
    calls.map(([name]) => name),
    ["createLabel", "addLabels", "createComment"],
  );
  const [, comment] = calls.at(-1);
  assert.equal(comment.issue_number, 42);
  assert.ok(
    comment.body.startsWith(
      `${SHORTCUT_COMMENT_MARKER}\n@fabiabecaus this pull request changes keyboard shortcuts.`,
    ),
  );
  assert.match(comment.body, /createHotkey\("Mod\+K", open\)/u);
});

test("later pushes update the existing comment instead of posting again", async () => {
  const stale = {
    id: 7,
    body: renderShortcutComment({ watchers: "@fabiabecaus", summary: "old" }),
  };
  const { github, calls } = fakeGithub({ comments: [{ id: 1, body: "unrelated" }, stale] });
  const result = await syncShortcutNotice({
    github,
    ...noticeInput({ pullLabels: ["shortcuts"] }),
  });
  assert.deepEqual(result, { action: "updated" });
  assert.deepEqual(
    calls.map(([name]) => name),
    ["updateComment"],
  );
  assert.equal(calls[0][1].comment_id, 7);
});

test("an unchanged comment body is left alone", async () => {
  const { summary } = noticeInput({});
  const current = { id: 7, body: renderShortcutComment({ watchers: "@fabiabecaus", summary }) };
  const { github, calls } = fakeGithub({ comments: [current] });
  await syncShortcutNotice({ github, ...noticeInput({ pullLabels: ["shortcuts"] }) });
  assert.deepEqual(calls, []);
});

test("a push that drops the shortcut change clears the label and the comment", async () => {
  const stale = {
    id: 7,
    body: renderShortcutComment({ watchers: "@fabiabecaus", summary: "old" }),
  };
  const { github, calls } = fakeGithub({ comments: [stale] });
  const result = await syncShortcutNotice({
    github,
    ...noticeInput({ changed: false, pullLabels: ["shortcuts", "bug"] }),
  });
  assert.deepEqual(result, { action: "cleared" });
  assert.deepEqual(
    calls.map(([name]) => name),
    ["removeLabel", "updateComment"],
  );
  assert.equal(calls[1][1].body, renderShortcutClearedComment());
});

test("a pull request without shortcut changes is left untouched", async () => {
  const { github, calls } = fakeGithub();
  const result = await syncShortcutNotice({ github, ...noticeInput({ changed: false }) });
  assert.deepEqual(result, { action: "unchanged" });
  assert.deepEqual(calls, []);
});
