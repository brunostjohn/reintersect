/// <reference types="jest" />

import type { ExternalReferenceDetails } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { snapshotOfReferenceDetails } from "@reintersect/effect/schema/connectorResourceProjection";
import { TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { IntegrationReferenceBlock } from "./IntegrationReferenceBlock";
import { IntegrationReferenceChip } from "./IntegrationReferenceChip";

const mockOpenLink = jest.fn();
const mockQuery: { row: unknown; type: string } = { row: undefined, type: "unknown" };

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: unknown }) => children,
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Text } = require("react-native");

  return {
    ...jest.requireActual("@reintersect/ui-react-native/theme"),
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  Easing: { linear: undefined },
  useAnimatedStyle: () => ({}),
  useReducedMotion: () => true,
  useSharedValue: (value: unknown) => ({ get: () => value, set: () => undefined }),
  withRepeat: (value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
jest.mock("lowlight", () => ({ common: {}, createLowlight: () => ({ registered: () => false }) }));
jest.mock("@/components/blocks/data", () => ({ dataNodes: {} }));
jest.mock("@/components/blocks/actions", () => ({ actionNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: unknown) =>
    query ? [mockQuery.row, { type: mockQuery.type }] : [undefined, { type: "unknown" }],
}));
jest.mock("@reintersect/zero", () => ({
  queries: {
    connectorResources: { byRef: (args: unknown) => ({ byRef: args }) },
    posts: { reference: (args: unknown) => ({ post: args }) },
  },
}));
jest.mock("@/components/blocks/core/useInstalledApps", () => ({
  useInstalledApps: () => ({
    apps: [],
    attributionOf: (appId: string | undefined) =>
      appId === "deployer" ? { name: "Deployer" } : undefined,
    byInstallId: () => undefined,
  }),
}));

const IDENTIFIER = "deployer:deploy:42";

const URL = "https://deployer.dev/deploys/42";

const ATTRS: ExternalReferenceAttrs = {
  provider: "integration",
  identifier: IDENTIFIER,
  url: URL,
  title: null,
};

const IDENTITY = {
  provider: "integration",
  appId: "deployer",
  kind: "deploy",
  externalId: "42",
  identifier: IDENTIFIER,
  url: URL,
  title: "Deploy 42",
  description: null,
} as const;

const SYNCED_AT = Date.parse("2026-10-08T11:00:00.000Z");

const rowOf = (details: ExternalReferenceDetails, goneAt: number | null = null) => {
  const snapshot = snapshotOfReferenceDetails(details);

  return {
    ...snapshot,
    provider: "Integration",
    externalRef: `integration:${IDENTIFIER}`,
    externalCreatedAt: null,
    externalUpdatedAt: snapshot.externalUpdatedAt?.getTime() ?? null,
    syncedAt: SYNCED_AT,
    goneAt,
  };
};

const granted = (fields: Record<string, unknown> = {}): ExternalReferenceDetails => ({
  ...IDENTITY,
  access: "granted",
  summary: "Shipped to production",
  ...fields,
});

const withheld = (access: "notFound" | "forbidden" | "unauthorized"): ExternalReferenceDetails => ({
  ...IDENTITY,
  access,
});

const BLOCK_TREE = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy 42" },
  content: [{ type: "uiText", content: [{ type: "text", text: "Rolled out to 3 regions" }] }],
};

const showing = (row: unknown, type = "complete") => {
  mockQuery.row = row;
  mockQuery.type = type;
};

const renderBlock = () =>
  render(
    <TiptapContentProvider onOpenLink={mockOpenLink}>
      <IntegrationReferenceBlock attrs={ATTRS} />
    </TiptapContentProvider>,
  );

const renderChip = () =>
  render(
    <TiptapContentProvider onOpenLink={mockOpenLink}>
      <IntegrationReferenceChip attrs={ATTRS} />
    </TiptapContentProvider>,
  );

beforeEach(() => {
  mockOpenLink.mockClear();
  showing(undefined, "unknown");
});

describe("IntegrationReferenceBlock", () => {
  it("shows the title and source line while loading", () => {
    const screen = renderBlock();

    expect(screen.getByText("deployer.dev/deploys/42")).toBeTruthy();
    expect(screen.getByText("Deployer")).toBeTruthy();
    expect(screen.getByText("Deploy")).toBeTruthy();
    expect(screen.queryByText(/aren’t in yet/u)).toBeNull();
  });

  it("explains a reference with no synced details yet", () => {
    showing(undefined);
    const screen = renderBlock();

    expect(screen.getByText("Details for this deploy aren’t in yet.")).toBeTruthy();
  });

  it("explains a failed lookup", () => {
    showing(undefined, "error");
    const screen = renderBlock();

    expect(screen.getByText("Deploy details didn’t load")).toBeTruthy();
  });

  it("renders a granted card with summary, attribution and update time", () => {
    showing(
      rowOf(
        granted({
          subtitle: "main",
          status: { state: "success", label: "Live" },
          updatedAt: "2026-10-08T10:00:00.000Z",
        }),
      ),
    );
    const screen = renderBlock();

    expect(screen.getByText("Deploy 42")).toBeTruthy();
    expect(screen.getByText("main")).toBeTruthy();
    expect(screen.getByText("Shipped to production")).toBeTruthy();
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByText("via Deployer")).toBeTruthy();
    expect(screen.getByText(/^Updated /u)).toBeTruthy();
  });

  it("renders a granted block tree bare with the reference attribution", () => {
    showing(rowOf(granted({ block: BLOCK_TREE })));
    const screen = renderBlock();

    expect(screen.getByText("Rolled out to 3 regions")).toBeTruthy();
    expect(screen.queryByText("Shipped to production")).toBeNull();
    expect(screen.getAllByText("via Deployer")).toHaveLength(1);
  });

  it("opens the reference url from the card", () => {
    showing(rowOf(granted()));
    const screen = renderBlock();

    fireEvent.press(screen.getByRole("link"));

    expect(mockOpenLink).toHaveBeenCalledWith(URL);
  });

  it.each([
    ["notFound", "This deploy wasn’t found. It may have been moved or deleted."],
    ["forbidden", "This deploy is restricted, so its details aren’t shared with this workspace."],
    ["unauthorized", "Reintersect isn’t connected to Deployer right now."],
  ] as const)("explains a %s reference", (access, message) => {
    showing(rowOf(withheld(access)));
    const screen = renderBlock();

    expect(screen.getByText(message)).toBeTruthy();
    expect(screen.getByText("via Deployer")).toBeTruthy();
    expect(screen.queryByText(/^Updated /u)).toBeNull();
  });

  it("asks for an admin when the app is not connected", () => {
    showing(rowOf(withheld("unauthorized")));
    const screen = renderBlock();

    expect(screen.getByText("Ask a workspace admin to check the connection.")).toBeTruthy();
  });

  it("marks a removed reference", () => {
    showing(rowOf(granted(), SYNCED_AT));
    const screen = renderBlock();

    expect(screen.getByText("Removed")).toBeTruthy();
    expect(screen.getByText("This deploy is no longer available.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("IntegrationReferenceChip", () => {
  it("uses the granted title", () => {
    showing(rowOf(granted()));
    const screen = renderChip();

    expect(screen.getByText("Deploy 42")).toBeTruthy();
    fireEvent.press(screen.getByRole("link"));
    expect(mockOpenLink).toHaveBeenCalledWith(URL);
  });

  it.each([
    ["notFound", "Not found"],
    ["forbidden", "Restricted"],
    ["unauthorized", "Not connected"],
  ] as const)("adds the %s pill", (access, pill) => {
    showing(rowOf(withheld(access)));
    const screen = renderChip();

    expect(screen.getByText("deployer.dev/deploys/42")).toBeTruthy();
    expect(screen.getByText(pill)).toBeTruthy();
  });

  it("marks a removed reference", () => {
    showing(rowOf(granted(), SYNCED_AT));
    const screen = renderChip();

    expect(screen.getByText("Removed")).toBeTruthy();
  });
});
