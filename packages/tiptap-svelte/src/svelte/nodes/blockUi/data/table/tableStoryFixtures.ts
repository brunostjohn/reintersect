import { node } from "#svelte/nodes/blockUi/data/storyNodes.ts";

const COLUMNS = [
  { key: "title", label: "Incident", kind: "text", sortable: true },
  { key: "status", label: "Status", kind: "status", sortable: true },
  { key: "owner", label: "Owner", kind: "person", sortable: true },
  { key: "severity", label: "Severity", kind: "badge", sortable: true },
  { key: "minutes", label: "Minutes open", kind: "number", sortable: true, unit: "min" },
  { key: "cost", label: "Cost", kind: "number", format: "currency", currency: "USD" },
  { key: "opened", label: "Opened", kind: "time", sortable: true },
  { key: "runbook", label: "Runbook", kind: "link" },
];

const TITLES = [
  "Checkout times out at night",
  "Webhook retries pile up",
  "Search index lagging",
  "Login emails delayed",
  "CDN cache misses spike",
  "Billing export failed",
  "Mobile push not delivered",
];

const OWNERS = ["Ada Lovelace", "Grace Hopper", "Katherine Johnson", "Alan Turing"];

const STATES = [
  { state: "failure", label: "Open" },
  { state: "running", label: "Mitigating" },
  { state: "warning", label: "Monitoring" },
  { state: "done" },
];

const SEVERITIES = [
  { label: "SEV1", tone: "danger" },
  { label: "SEV2", tone: "warning" },
  { label: "SEV3", tone: "info" },
];

const row = (index: number, menu?: ReadonlyArray<Record<string, unknown>>) => ({
  key: `incident_${index}`,
  href: `https://status.example.com/incidents/${index}`,
  cells: {
    title: `${TITLES[index % TITLES.length]}${index >= TITLES.length ? ` #${index}` : ""}`,
    status: STATES[index % STATES.length],
    owner: { name: OWNERS[index % OWNERS.length] },
    severity: SEVERITIES[index % SEVERITIES.length],
    minutes: (index * 37) % 400,
    cost: index * 1_850_000 + 420,
    opened: `2026-10-0${(index % 4) + 1}T0${index % 10}:15:00Z`,
    runbook: { label: "Runbook", href: `https://runbooks.example.com/${index}` },
  },
  ...(menu === undefined ? {} : { menu }),
});

const ROW_MENU = [
  { itemType: "action", label: "Acknowledge", icon: "check", action: { ref: "a0" } },
  { itemType: "link", label: "Open in status page", href: "https://status.example.com" },
  { itemType: "copy", label: "Copy incident id", copy: "INC-2041" },
  {
    itemType: "action",
    label: "Close incident",
    icon: "circle-x",
    action: { ref: "a1" },
    intent: "destructive",
    confirm: {
      title: "Close this incident?",
      body: "Responders stop getting pages for it.",
    },
  },
];

const table = (attrs: Record<string, unknown>) => node("uiTable", { columns: COLUMNS, ...attrs });

export const TABLE_POPULATED = [
  table({ label: "Open incidents", rows: Array.from({ length: 7 }, (_, index) => row(index)) }),
];

export const TABLE_PAGED = [
  table({
    label: "All incidents",
    pageSize: 10,
    rows: Array.from({ length: 42 }, (_, index) => row(index)),
  }),
];

export const TABLE_EMPTY = [table({ label: "Open incidents", rows: [] })];

export const TABLE_ROW_MENUS = [
  table({
    label: "Incidents with actions",
    rows: Array.from({ length: 4 }, (_, index) => row(index, ROW_MENU)),
  }),
];

export const TABLE_SPARSE = [
  node("uiTable", {
    label: "Deploys with missing details",
    columns: [
      { key: "service", label: "Service", kind: "text" },
      { key: "region", label: "Region", kind: "text" },
      { key: "duration", label: "Duration", kind: "number", format: "duration" },
      { key: "size", label: "Image", kind: "number", format: "bytes" },
    ],
    rows: [
      { key: "d1", cells: { service: "web", region: "iad1", duration: 74_000, size: 182_400_000 } },
      { key: "d2", cells: { service: "worker", duration: 1250 } },
      { key: "d3", cells: { service: "search" } },
    ],
  }),
];

export const TABLE_LONG_VALUES = [
  node("uiTable", {
    label: "Release notes",
    columns: [
      { key: "change", label: "Change", kind: "text" },
      { key: "detail", label: "Detail", kind: "text" },
      { key: "count", label: "Files", kind: "number" },
    ],
    rows: [
      {
        key: "r1",
        cells: {
          change: "Rewrite the reference chip",
          detail:
            "The chip now reads its title from the connector record when it exists, falls back to the URL path when it does not, and never shows a raw identifier to people outside the workspace.",
          count: 1284,
        },
      },
      {
        key: "r2",
        cells: {
          change: "averyveryverylongunbrokenidentifierthatmustwrapsomewheresafely_0123456789",
          detail: "Short",
          count: 1e300,
        },
      },
      { key: "r3", cells: { change: "Missing detail cell" } },
    ],
  }),
];

export const TABLE_LINK_FALLBACKS = [
  node("uiTable", {
    label: "Linked rows with missing cells",
    columns: [
      { key: "title", label: "Incident", kind: "text", sortable: true },
      { key: "owner", label: "Owner", kind: "person" },
      { key: "runbook", label: "Runbook", kind: "link" },
      { key: "minutes", label: "Minutes open", kind: "number", unit: "min" },
    ],
    rows: [
      {
        key: "titled",
        href: "https://status.example.com/incidents/1",
        cells: {
          title: "Checkout times out at night",
          owner: { name: "Ada Lovelace" },
          runbook: { label: "Runbook", href: "https://runbooks.example.com/1" },
          minutes: 42,
        },
      },
      {
        key: "untitled",
        href: "https://status.example.com/incidents/2",
        cells: {
          runbook: { label: "Runbook", href: "https://runbooks.example.com/2" },
          minutes: 17,
        },
      },
      { key: "blank", href: "https://status.example.com/incidents/3", cells: {} },
    ],
  }),
];
