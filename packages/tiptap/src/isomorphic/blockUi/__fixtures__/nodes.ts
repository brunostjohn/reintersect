import {
  actionButton,
  actions,
  block,
  header,
  line,
  link,
  node,
  paragraph,
  submitButton,
  text,
  uiText,
} from "./build.ts";

const PERSON = {
  name: "Ada Lovelace",
  memberId: "member_1",
  href: "https://example.com/ada",
  avatarSrc: "https://avatars.example.com/ada.png",
};

export const BLOCK_UI_NODE_FIXTURES = {
  header: block(
    node("uiHeader", { href: "https://github.com/acme/app/pull/12" }, [
      node("uiHeaderLeading", undefined, [node("uiIcon", { name: "git-pull-request" })]),
      node("uiHeaderTitle", undefined, [
        text("Fix the sync race "),
        text("#12", [{ type: "code" }]),
      ]),
      node("uiHeaderTrailing", undefined, [node("uiStatus", { state: "running", label: "Open" })]),
    ]),
    line("Body"),
  ),
  headerOnly: block(header("Deploy finished", node("uiStatus", { state: "success" }))),
  sectionAndToggle: block(
    node("uiSection", { handle: "s:details", title: "Details", collapsed: true }, [
      line("Hidden until expanded"),
    ]),
    actions(
      node("uiButton", { buttonType: "toggle", label: "Show details", section: "s:details" }),
    ),
  ),
  footer: block(line("Body"), node("uiFooter", undefined, [line("Updated just now")])),
  metaFooter: block(
    line("Body"),
    node("uiFooter", undefined, [
      node("uiMetaList", undefined, [node("uiMetaItem", undefined, [text("Synced")])]),
    ]),
  ),
  stack: block(node("uiStack", undefined, [line("One"), line("Two")])),
  row: block(
    node("uiRow", undefined, [
      line("Left"),
      actionButton("Go", "a0", { icon: "rocket" }),
      node("uiMenu", { label: "More", icon: "ellipsis" }, [
        node("uiMenuItem", { itemType: "copy", label: "Copy id", copy: "deploy_42" }),
      ]),
    ]),
    node("uiRow", undefined, [
      line("Reviewers"),
      node("uiAvatarStack", { people: [{ name: "Grace Hopper" }] }),
    ]),
  ),
  columns: block(
    node("uiColumns", undefined, [
      node("uiColumn", undefined, [line("Left column")]),
      node("uiColumn", undefined, [line("Right column")]),
    ]),
  ),
  actions: block(
    line("Deploy 42 is live"),
    actions(
      node("uiButton", {
        buttonType: "link",
        label: "Open",
        href: "https://example.com",
        icon: "external-link",
        iconOnly: true,
      }),
      node("uiButton", { buttonType: "copy", label: "Copy id", copy: "deploy_42" }),
      actionButton("Retry", "a1"),
      actionButton("Delete", "a0", {
        intent: "destructive",
        confirm: { title: "Delete it?", body: "This cannot be undone." },
      }),
    ),
  ),
  menu: block(
    actions(
      actionButton("Archive", "a1"),
      node("uiMenu", { label: "More", icon: "ellipsis" }, [
        node("uiMenuItem", {
          itemType: "action",
          label: "Remove",
          action: { ref: "a0" },
          intent: "destructive",
          confirm: { title: "Remove it?" },
        }),
        node("uiMenuSeparator"),
        node("uiMenuItem", { itemType: "link", label: "View", href: "https://example.com/view" }),
        node("uiMenuItem", {
          itemType: "copy",
          label: "Copy link",
          copy: "https://example.com/view",
        }),
      ]),
    ),
  ),
  metaList: block(
    node("uiMetaList", undefined, [
      node("uiMetaItem", { icon: "user" }, [node("uiPerson", PERSON)]),
      node("uiMetaItem", undefined, [
        text("opened "),
        node("uiTime", { datetime: "2026-10-04T09:30:00Z", format: "relative" }),
      ]),
    ]),
  ),
  facts: block(
    node("uiFacts", undefined, [
      node("uiFact", { label: "Branch" }, [text("fix/sync", [{ type: "code" }])]),
      node("uiFact", { label: "Labels" }, [
        node("uiBadge", { label: "bug", swatch: "#d73a4a" }),
        node("uiBadge", { label: "p1", tone: "danger" }),
        node("uiBadge", { label: "flaky", icon: "flame" }),
      ]),
    ]),
  ),
  metrics: block(
    node("uiMetrics", undefined, [
      node("uiMetric", {
        label: "Latency",
        value: 120,
        unit: "ms",
        delta: { value: -0.08, percent: true, goodWhen: "down" },
        trend: [130, 128, 120],
      }),
      node("uiMetric", { label: "Errors", value: 3 }),
      node("uiMetric", {
        label: "Spend",
        value: 1200,
        format: "currency",
        currency: "USD",
        delta: { value: 150, goodWhen: "down" },
      }),
    ]),
  ),
  itemList: block(
    node("uiItemList", undefined, [
      node("uiItem", { href: "https://example.com/1" }, [
        node("uiItemLeading", undefined, [node("uiStatus", { state: "success", label: "Merged" })]),
        node("uiItemTitle", undefined, [text("Ship the importer")]),
        node("uiItemDescription", undefined, [text("Moves Slack history in")]),
        node("uiItemTrailing", undefined, [node("uiDuration", { ms: 3_723_000 })]),
      ]),
      node("uiItem", undefined, [
        node("uiItemTitle", undefined, [text("Second")]),
        node("uiItemTrailing", undefined, [text("2 left")]),
      ]),
    ]),
  ),
  steps: block(
    node("uiSteps", undefined, [
      node("uiStep", { label: "Build", state: "success", description: "Compiled in 3m" }),
      node("uiStep", { label: "Deploy", state: "queued" }),
    ]),
  ),
  callout: block(
    node("uiCallout", { tone: "warning", title: "Heads up" }, [line("Deploys pause at 5pm")]),
    node("uiCallout", { icon: "megaphone" }, [
      line("Release notes are out"),
      node("uiMetaList", undefined, [node("uiMetaItem", undefined, [text("v2.4.0")])]),
    ]),
  ),
  form: block(
    node("uiForm", { action: { ref: "a0" } }, [
      node("uiTextInput", {
        input: "reason",
        label: "Reason",
        placeholder: "Why?",
        multiline: true,
        required: true,
        maxLength: 500,
      }),
      node("uiDateTimePicker", {
        input: "when",
        label: "When",
        mode: "datetime",
        value: "2026-10-05T10:00:00Z",
        min: "2026-10-04",
      }),
      node("uiSelect", {
        input: "env",
        label: "Environment",
        scope: "viewer",
        options: [
          { value: "prod", label: "Production" },
          { value: "staging", label: "Staging", group: "Pre-prod" },
        ],
        value: "prod",
      }),
      node("uiToggle", { input: "notify", label: "Notify the team", scope: "viewer", value: true }),
      actions(submitButton("Schedule")),
    ]),
  ),
  tabs: block(
    node("uiTabs", { label: "Views" }, [
      node("uiTab", { label: "Checks", icon: "list-checks", count: 3 }, [line("All green")]),
      node("uiTab", { label: "Files" }, [line("4 files")]),
    ]),
  ),
  choiceGroup: block(
    node(
      "uiChoiceGroup",
      {
        input: "i:vote",
        label: "Ship it?",
        appearance: "list",
        scope: "viewer",
        results: "host",
        multiple: false,
        clearable: true,
        onChange: { ref: "a0" },
      },
      [
        node("uiChoice", { value: "go", label: "Go" }),
        node("uiChoice", { value: "no-go", label: "No go", description: "Needs more testing" }),
      ],
    ),
  ),
  sharedChoiceGroup: block(
    node(
      "uiChoiceGroup",
      {
        input: "priority",
        label: "Priority",
        appearance: "segmented",
        scope: "shared",
        results: "integration",
        value: ["high"],
        onChange: { ref: "a2" },
      },
      [
        node("uiChoice", { value: "high", label: "High", count: 3 }),
        node("uiChoice", { value: "low", label: "Low", count: 1 }),
      ],
    ),
  ),
  searchSelect: block(
    node("uiSelect", {
      input: "i:project",
      label: "Project",
      scope: "shared",
      search: { ref: "a3" },
      onChange: { ref: "a4" },
      value: "proj_9",
      selectedLabel: "Project nine",
    }),
  ),
  viewerToggle: block(
    node("uiToggle", {
      input: "i:watch",
      label: "Watch",
      description: "Get pinged on changes",
      scope: "viewer",
      onChange: { ref: "a0" },
    }),
  ),
  divider: block(line("Above"), node("uiDivider"), line("Below")),
  progress: block(
    node("uiProgress", { label: "Rollout", value: 40, max: 50, unit: "hosts" }),
    node("uiProgress", { value: 25 }),
  ),
  avatarStack: block(
    node("uiAvatarStack", {
      label: "Reviewers",
      people: [PERSON, { name: "Grace Hopper" }],
    }),
  ),
  table: block(
    node("uiTable", {
      label: "Deploys",
      columns: [
        { key: "service", label: "Service", kind: "text", sortable: true },
        { key: "duration", label: "Duration", kind: "number", format: "duration" },
        { key: "cost", label: "Cost", kind: "number", format: "currency", currency: "EUR" },
        { key: "status", label: "Status", kind: "status" },
        { key: "owner", label: "Owner", kind: "person" },
        { key: "at", label: "At", kind: "time" },
        { key: "tier", label: "Tier", kind: "badge" },
        { key: "logs", label: "Logs", kind: "link" },
      ],
      rows: [
        {
          key: "api",
          cells: {
            service: "api | edge",
            duration: 42_000,
            cost: 12.5,
            status: { state: "success", label: "Live" },
            owner: PERSON,
            at: "2026-10-04T08:00:00Z",
            tier: { label: "Tier 1", tone: "info" },
            logs: { label: "Logs", href: "https://example.com/logs/api" },
          },
          href: "https://example.com/api",
          menu: [
            {
              itemType: "action",
              label: "Roll back",
              action: { ref: "a5" },
              intent: "destructive",
              confirm: { title: "Roll back api?" },
            },
          ],
        },
        { key: "web", cells: { service: "web", status: { state: "queued" } } },
      ],
      pageSize: 10,
    }),
  ),
  chart: block(
    node("uiChart", {
      kind: "bar",
      title: "Deploys per day",
      unit: "deploys",
      series: [
        {
          name: "Prod",
          points: [
            { label: "Mon", value: 4 },
            { label: "Tue", value: 6 },
          ],
        },
        {
          name: "Staging",
          points: [
            { label: "Mon", value: 9 },
            { label: "Tue", value: 11 },
          ],
        },
      ],
    }),
  ),
  donut: block(
    node("uiChart", {
      kind: "donut",
      title: "Votes",
      format: "percent",
      series: [
        {
          name: "Votes",
          points: [
            { label: "Go", value: 0.75 },
            { label: "No go", value: 0.25 },
          ],
        },
      ],
    }),
  ),
  image: block(
    node("uiImage", {
      src: "https://example.com/build-graph.png",
      alt: "Build graph",
      aspect: "16:9",
      size: "md",
    }),
    node("uiImage", {
      src: "https://example.com/texture.png",
      decorative: true,
      aspect: "auto",
      size: "thumb",
    }),
  ),
  file: block(
    node("uiFile", {
      name: "build.zip",
      href: "https://example.com/build.zip",
      sizeBytes: 2048,
      mimeType: "application/zip",
    }),
  ),
  reference: block(
    node("uiReference", { url: "https://linear.app/acme/issue/ENG-1", display: "chip" }),
  ),
  text: block(
    node("uiText", { muted: true, maxLines: 2 }, [
      text("Bold ", [{ type: "bold" }]),
      text("italic ", [{ type: "italic" }]),
      text("strike ", [{ type: "strike" }]),
      text("code", [{ type: "code" }]),
    ]),
  ),
  inlineAtoms: block(
    uiText(
      node("uiIcon", { name: "app", label: "Acme", tone: "info" }),
      text(" "),
      node("mention", {
        id: "member_1",
        text: "Ada",
        itemType: "person",
        emoji: null,
        contextLabel: null,
      }),
      text(" "),
      node("emoji", { name: "rocket" }),
      node("hardBreak"),
      node("uiDuration", { ms: 0 }),
      node("uiTime", { datetime: "2026-10-04", format: "date" }),
    ),
  ),
  prose: block(
    node("uiProse", undefined, [
      node("heading", { level: 2 }, [text("Release notes")]),
      paragraph(text("Read the "), text("guide", [link("https://example.com/guide")]), text(".")),
      node("bulletList", undefined, [
        node("listItem", undefined, [
          paragraph(text("First")),
          node("bulletList", undefined, [node("listItem", undefined, [paragraph(text("Nested"))])]),
        ]),
        node("listItem", undefined, [paragraph(text("Second"))]),
      ]),
      node("orderedList", { start: 3, type: null }, [
        node("listItem", undefined, [paragraph(text("Third"))]),
      ]),
      node("blockquote", undefined, [paragraph(text("Quoted"))]),
      node("codeBlock", { language: "typescript" }, [text("const a = 1;")]),
    ]),
  ),
  quote: block(
    node("uiQuote", { by: "Ada Lovelace", at: "2026-10-01", href: "https://example.com/q" }, [
      paragraph(text("That brain of mine is something more than merely mortal.")),
    ]),
  ),
  header2: block(header("Plain header", node("uiBadge", { label: "New" })), line("Body")),
};
