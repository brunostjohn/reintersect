import type { CatalogFile, Finding } from "#audit/types";
import { Either } from "effect";
import { describe, expect, it } from "vitest";
import { validateCatalog } from "#audit/catalog";
import { parseArguments } from "#audit/cli";
import { isScanned, SCAN_ROOTS } from "#audit/files";
import { icuIssues } from "#audit/icu";
import { frequencyOf } from "#audit/report";
import { scanSource } from "#audit/scan";
import { isClassLike, isCode, isDateFormat, isTechnical } from "#audit/text";

const COMPONENT = `<script lang="ts">
  import { toast } from "svelte-sonner";

  let { label = "Default label" } = $props();

  const notify = () => toast.success("Saved the thing");
</script>

<h1>Welcome back</h1>
<p>A &amp; B&nbsp;&rarr;</p>
<p>{count} &middot; 3</p>
<input placeholder="Search people" class="Big Title Here" data-testid="Search Input" />
<Button aria-label="Actions for {name}" variant="ghost">Open</Button>
<Card heading="Team settings" title={open ? "Close panel" : "Open panel"} />
<svg><title>Logo mark</title></svg>
<!-- i18n-ignore: product name -->
<span>Reintersect <b>Inc</b></span>
<!-- i18n-ignore -->
<span>Unexplained</span>
{#each items as item (item.id)}
  <li>Item {item.name}</li>
{/each}
{#snippet row()}
  <em>Snippet text</em>
{/snippet}
<button onclick={() => toast.error("Couldn't save")}>{"Inline copy here"}</button>
<div lang="en" style="color: red" id="Main Area" rel="noopener noreferrer"></div>
<a href="/settings/profile">{m.settings_user_title()}</a>
`;

const MODULE = `import { Schema } from "effect";
import { toast } from "svelte-sonner";

export const config = {
  label: "Workspace",
  description: "Everything about the workspace",
  variant: "ghost",
  className: "flex items-center gap-2",
};
toast.error("Couldn't save", { description: "Try again later" });
confirm("Delete this post?");
const classes = "px-2 py-1 text-sm hover:bg-muted";
const lowercase = "just now";
posthog.capture("post created", { event: "post created" });
throw new Error("Something broke badly");
class Missing extends Schema.TaggedError<Missing>()("Missing", { message: Schema.String }) {}
const Kind = Schema.Literal("first kind", "second kind");
const skipped = "Two words"; // i18n-ignore: fixture data
// i18n-ignore: next line fixture
const alsoSkipped = "Three more words";
const unexplained = "Four more words"; // i18n-ignore
const status = value === "Needs review" ? 1 : 2;
switch (value) { case "Some case": break; }
const labels: Record<string, string> = { "Key Name": "Value text here" };
const format = timestamp.format("MMM D, YYYY");
const url = "https://example.com/some path";
const joined = \`\${count} members joined\`;
console.log("Debug message here");
Effect.logInfo("Log message here");
cn("Not a class but skipped");
const styles = tv({ variants: { size: { lg: "Large size text" } } });
if (list.includes("Some value")) {}
const pattern = /hello world/;
const shade = "rgba(0, 0, 0, 0.14)";
titleStore.title = "Settings | Reintersect";
`;

const scan = (path: string, source: string) => scanSource({ file: path, source }).findings;

const flagged = (findings: ReadonlyArray<Finding>) =>
  findings.filter((finding) => !finding.ignored).map((finding) => [finding.category, finding.text]);

const texts = (findings: ReadonlyArray<Finding>) => findings.map((finding) => finding.text);

describe("markup walker", () => {
  const findings = scan("Fixture.svelte", COMPONENT);

  it("flags text, attributes, component props, svg titles and expression literals", () => {
    expect(flagged(findings)).toEqual([
      ["text", "Welcome back"],
      ["text", "A & B →"],
      ["attribute", "Search people"],
      ["attribute", "Actions for {name}"],
      ["text", "Open"],
      ["attribute", "Team settings"],
      ["attribute", "Logo mark"],
      ["text", "Item"],
      ["text", "Snippet text"],
      ["field", "Default label"],
      ["call", "Saved the thing"],
      ["attribute", "Close panel"],
      ["attribute", "Open panel"],
      ["call", "Couldn't save"],
      ["text", "Inline copy here"],
      ["suppression", "i18n-ignore"],
    ]);
  });

  it("reports repo positions for each finding", () => {
    expect(findings[0]).toMatchObject({ file: "Fixture.svelte", line: 9, column: 5 });
  });

  it("suppresses the node after an i18n-ignore comment, including its children", () => {
    const ignored = findings.filter((finding) => finding.ignored);

    expect(ignored.map((finding) => [finding.text, finding.reason])).toEqual([
      ["Reintersect", "product name"],
      ["Inc", "product name"],
      ["Unexplained", undefined],
    ]);
  });

  it("skips technical attributes and collects message references", () => {
    expect(texts(findings)).not.toContain("Big Title Here");
    expect(texts(findings)).not.toContain("Main Area");
    expect(texts(findings)).not.toContain("Search Input");
    expect(texts(findings)).not.toContain("noopener noreferrer");
    expect(scanSource({ file: "Fixture.svelte", source: COMPONENT }).references).toEqual([
      "settings_user_title",
    ]);
  });

  it("suppresses a whole file from its first lines", () => {
    const source = "<!-- i18n-ignore-file: marketing sample -->\n<p>Hello there</p>\n";

    expect(scan("Sample.svelte", source)).toMatchObject([
      { text: "Hello there", ignored: true, reason: "marketing sample" },
    ]);
  });
});

describe("script walker", () => {
  const findings = scan("fixture.ts", MODULE);

  it("flags config fields, dialog calls, sentences and title assignments", () => {
    expect(flagged(findings)).toEqual([
      ["field", "Workspace"],
      ["field", "Everything about the workspace"],
      ["call", "Couldn't save"],
      ["call", "Try again later"],
      ["call", "Delete this post?"],
      ["sentence", "just now"],
      ["sentence", "Value text here"],
      // biome-ignore lint/suspicious/noTemplateCurlyInString: the walker reports template placeholders verbatim
      ["sentence", "${count} members joined"],
      ["field", "Settings | Reintersect"],
      ["suppression", "i18n-ignore"],
    ]);
  });

  it("honours same-line and previous-line suppressions", () => {
    expect(
      findings
        .filter((finding) => finding.ignored)
        .map((finding) => [finding.text, finding.reason]),
    ).toEqual([
      ["Two words", "fixture data"],
      ["Three more words", "next line fixture"],
      ["Four more words", undefined],
    ]);
  });

  it("never flags analytics, errors, schemas, logs, class helpers or comparisons", () => {
    const seen = texts(findings);

    for (const text of [
      "post created",
      "Something broke badly",
      "first kind",
      "Debug message here",
      "Log message here",
      "Not a class but skipped",
      "Large size text",
      "Needs review",
      "Some case",
      "Some value",
      "Key Name",
      "MMM D, YYYY",
      "px-2 py-1 text-sm hover:bg-muted",
      "rgba(0, 0, 0, 0.14)",
    ]) {
      expect(seen).not.toContain(text);
    }
  });
});

describe("React Native JSX walker", () => {
  const findings = scan(
    "apps/mobile/components/Example.tsx",
    `import { Alert, Text, View } from "react-native";
const title = "Welcome back";
const content = <View className="Big Title Here" testID="Action Row">
  <Text>Hello {person.name}</Text>
  <Button title="Save" accessibilityLabel={open ? "Close menu" : "Open menu"}
    accessibilityHint="Shows the options" variant="secondary" />
  <Icon name="More options" />
  <Text>{"Try again"}</Text>
</View>;
Alert.alert("Download failed", "Please try again.");`,
  );

  it("flags JSX text, copy props, accessibility text and native alerts", () => {
    expect(flagged(findings)).toEqual([
      ["sentence", "Welcome back"],
      ["text", "Hello"],
      ["attribute", "Save"],
      ["attribute", "Close menu"],
      ["attribute", "Open menu"],
      ["attribute", "Shows the options"],
      ["text", "Try again"],
      ["call", "Download failed"],
      ["call", "Please try again."],
    ]);
  });

  it("finds both TSX and TS files in the mobile root and skips fixtures", () => {
    const components = SCAN_ROOTS.find(({ root }) => root === "apps/mobile/components");
    const lib = SCAN_ROOTS.find(({ root }) => root === "apps/mobile/lib");
    if (!(components && lib)) throw new Error("mobile audit roots missing");

    expect(isScanned(components, "Example.tsx")).toBe(true);
    expect(isScanned(lib, "routes.ts")).toBe(true);
    expect(isScanned(components, "Example.test.tsx")).toBe(false);
    expect(isScanned(components, "Example.stories.tsx")).toBe(false);
  });

  it("does not mistake visible words for utility classes or date tokens", () => {
    const source = `<View className="grow" testID="Add">
  <Text>Add</Text>
  <Text>(edited)</Text>
  <Text>{count} here</Text>
  <Text>{count === 1 ? "reply" : "replies"}</Text>
  <Button accessibilityLabel="add" />
</View>;
confirmDestructive({ confirmLabel: "Delete" });`;

    expect(flagged(scan("Example.tsx", source))).toEqual([
      ["text", "Add"],
      ["text", "(edited)"],
      ["text", "here"],
      ["text", "reply"],
      ["text", "replies"],
      ["attribute", "add"],
      ["field", "Delete"],
    ]);
  });
});

describe("technical strings", () => {
  it("recognises class lists without hiding capitalised or lowercase copy", () => {
    expect(isClassLike("flex items-center gap-2")).toBe(true);
    expect(isClassLike("grow")).toBe(true);
    expect(isClassLike("Sign-in required")).toBe(false);
    expect(isClassLike("is typing")).toBe(false);
  });

  it("recognises date formats, css and code", () => {
    expect(isDateFormat("ddd, MMM D")).toBe(true);
    expect(isDateFormat("HH:mm")).toBe(true);
    expect(isCode("cubic-bezier(0.22, 1, 0.36, 1)")).toBe(true);
    expect(isCode("height: 4px; margin: 0;")).toBe(true);
    expect(isCode("M3.5 7.5 5.5 9.5")).toBe(true);
    expect(isCode("pasteImageLinks")).toBe(true);
    expect(isTechnical("mailto:team@example.com")).toBe(true);
    expect(isTechnical("⟨⟩.png")).toBe(true);
    expect(isTechnical("name.jpg")).toBe(true);
    expect(isTechnical("Choose a photo.png")).toBe(false);
    expect(isTechnical("Add a reaction")).toBe(false);
  });
});

const LISTED = [
  "packages/copy/messages/en/settings-workspace.json",
  "packages/copy/messages/en/common-counts.json",
  "packages/copy/messages/en/missing.json",
];

const file = (name: string, messages: Record<string, string>): CatalogFile => ({
  path: `packages/copy/messages/en/${name}.json`,
  content: JSON.stringify(messages, null, 2),
});

const validate = (files: ReadonlyArray<CatalogFile>, references?: ReadonlyArray<string>) =>
  validateCatalog({
    settingsPath: "packages/copy/project.inlang/settings.json",
    listed: LISTED,
    files,
    references: references === undefined ? undefined : new Set(references),
  }).map((finding) => [finding.category, finding.text, finding.context]);

describe("catalog validation", () => {
  it("reports listed files missing on disk and files outside pathPattern", () => {
    expect(validate([file("settings-workspace", {}), file("stray", {})])).toEqual([
      ["catalog", "packages/copy/messages/en/common-counts.json", "listed file is missing"],
      ["catalog", "packages/copy/messages/en/missing.json", "listed file is missing"],
      ["catalog", "packages/copy/messages/en/stray.json", "file is not in pathPattern"],
    ]);
  });

  it("reports a file listed twice in pathPattern", () => {
    const findings = validateCatalog({
      settingsPath: "packages/copy/project.inlang/settings.json",
      listed: [...LISTED, LISTED[0]],
      files: [file("settings-workspace", {}), file("common-counts", {}), file("missing", {})],
      references: undefined,
    }).map((finding) => [finding.category, finding.text, finding.context]);

    expect(findings).toEqual([
      ["catalog", "packages/copy/messages/en/settings-workspace.json", "file is listed twice"],
    ]);
  });

  it("requires snake_case keys prefixed by the file stem", () => {
    const findings = validate([
      file("settings-workspace", { settings_user_title: "Title", settings_workspace_Bad: "Bad" }),
    ]);

    expect(findings).toContainEqual([
      "catalog",
      "settings_user_title",
      "key must start with settings_workspace_",
    ]);
    expect(findings).toContainEqual(["catalog", "settings_workspace_Bad", "key is not snake_case"]);
  });

  it("fails duplicate keys across files and warns on duplicate values", () => {
    const findings = validate([
      file("settings-workspace", { settings_workspace_members: "Members" }),
      file("common-counts", {
        settings_workspace_members: "Members",
        common_counts_people: "Members",
      }),
    ]);

    expect(findings).toContainEqual([
      "catalog",
      "settings_workspace_members",
      "duplicate key, also in packages/copy/messages/en/settings-workspace.json",
    ]);
    expect(findings).toContainEqual([
      "warning",
      "Members",
      "same value as settings_workspace_members",
    ]);
  });

  it("rejects # and exact matches inside plurals", () => {
    const findings = validate([
      file("common-counts", {
        common_counts_hash: "{count, plural, one {# member} other {# members}}",
        common_counts_exact: "{count, plural, =0 {nobody} other {{count} people}}",
        common_counts_valid: "{count, plural, one {{count} member} other {{count} members}}",
      }),
    ]);

    expect(findings).toEqual([
      ["catalog", "packages/copy/messages/en/settings-workspace.json", "listed file is missing"],
      ["catalog", "packages/copy/messages/en/missing.json", "listed file is missing"],
      ["catalog", "common_counts_hash", "# inside a plural branch; use {count}"],
      ["catalog", "common_counts_hash", "# inside a plural branch; use {count}"],
      ["catalog", "common_counts_exact", "exact match =0 never fires with numeric inputs"],
    ]);
  });

  it("reports keys no scanned file references", () => {
    const findings = validate(
      [file("common-counts", { common_counts_used: "Used", common_counts_dead: "Dead" })],
      ["common_counts_used"],
    );

    expect(findings).toContainEqual(["catalog", "common_counts_dead", "key is never referenced"]);
    expect(findings).not.toContainEqual([
      "catalog",
      "common_counts_used",
      "key is never referenced",
    ]);
  });
});

describe("icu checks", () => {
  it("accepts apostrophes, nested selects and formatted arguments", () => {
    expect(icuIssues("Couldn't share {name}'s link")).toEqual([]);
    expect(icuIssues("It''s {when, date, short}")).toEqual([]);
    expect(icuIssues("{kind, select, post {a post} other {a reply}}")).toEqual([]);
  });

  it("reports unbalanced braces", () => {
    expect(icuIssues("Hello {name")).toEqual(["unbalanced braces: missing }"]);
    expect(icuIssues("Hello name}")).toEqual(["unbalanced braces: stray }"]);
  });
});

describe("cli and file selection", () => {
  it("parses repeatable roots and rejects unknown flags", () => {
    expect(
      parseArguments(["--root", "apps/dashboard/src", "--root", "packages/ui", "--frequency"]),
    ).toEqual(
      Either.right({
        json: undefined,
        frequency: true,
        verbose: false,
        roots: ["apps/dashboard/src", "packages/ui"],
      }),
    );
    expect(parseArguments(["--json"])).toEqual(Either.left("--json requires a path"));
    expect(parseArguments(["--nope"])).toEqual(Either.left("unknown argument --nope"));
  });

  it("excludes stories, tests, fixtures and devtools", () => {
    const dashboard = SCAN_ROOTS.find(({ root }) => root === "apps/dashboard/src");
    const ui = SCAN_ROOTS.find(({ root }) => root === "packages/ui/src/lib");
    if (!(dashboard && ui)) throw new Error("audit roots missing");

    expect(isScanned(dashboard, "lib/components/Thing.svelte")).toBe(true);
    expect(isScanned(dashboard, "lib/devtools/Panel.svelte")).toBe(false);
    expect(isScanned(dashboard, "lib/components/Thing.stories.svelte")).toBe(false);
    expect(isScanned(dashboard, "lib/components/ThingPlayground.svelte")).toBe(false);
    expect(isScanned(dashboard, "lib/thing.test.ts")).toBe(false);
    expect(isScanned(dashboard, "lib/palette/paletteFixtures.ts")).toBe(false);
    expect(isScanned(ui, "components/code-preview/Preview.svelte")).toBe(false);
    expect(isScanned(ui, "components/ai-elements/Example.svelte")).toBe(false);
  });

  it("scans the share app's public story page although its files are named after stories", () => {
    const shared = SCAN_ROOTS.find(({ root }) => root === "apps/shared/src");
    if (!shared) throw new Error("audit root missing");

    expect(isScanned(shared, "lib/publicLinks/story/PublicStoryView.svelte")).toBe(true);
    expect(isScanned(shared, "lib/publicLinks/story/storyBlocks.ts")).toBe(true);
    expect(isScanned(shared, "lib/og/PublicLinkOgStory.svelte")).toBe(true);
    expect(isScanned(shared, "lib/publicLinks/publicStoryStoryFixture.ts")).toBe(false);
    expect(isScanned(shared, "lib/publicLinks/PublicStoryLinkPage.stories.svelte")).toBe(false);
  });
});

describe("frequency table", () => {
  it("counts repeated literals across files, most frequent first", () => {
    const finding = (path: string, text: string): Finding => ({
      file: path,
      line: 1,
      column: 1,
      text,
      category: "text",
      context: "<p>",
      ignored: false,
    });

    expect(
      frequencyOf([
        finding("a.svelte", "Cancel"),
        finding("b.svelte", "Cancel"),
        finding("b.svelte", "Cancel"),
        finding("a.svelte", "Save"),
        finding("b.svelte", "Save"),
        finding("c.svelte", "Save"),
        finding("c.svelte", "Once"),
      ]),
    ).toEqual([
      { value: "Cancel", count: 3, files: 2 },
      { value: "Save", count: 3, files: 3 },
    ]);
  });
});
