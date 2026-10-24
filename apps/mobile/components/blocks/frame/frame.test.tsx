/// <reference types="jest" />

import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { BlockFrameHost, BlockSession } from "@/components/blocks/core/types";
import { TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { fireEvent, render, within } from "@testing-library/react-native";
import { BlockUiTree } from "@/components/blocks/core/BlockUiTree";
import { BlockScope } from "@/components/blocks/core/context";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";
import { BlockAttribution } from "./BlockAttribution";

const mockOpenLink = jest.fn();

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: unknown }) => children,
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Text, View } = require("react-native");
  const passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    ...jest.requireActual("@reintersect/ui-react-native/theme"),
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: { Root: View, Trigger: passthrough, Content: passthrough },
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  Easing: { linear: undefined },
  useAnimatedStyle: (updater: () => unknown) => updater(),
  useReducedMotion: () => true,
  useSharedValue: (value: unknown) => ({ get: () => value, set: () => undefined }),
  withRepeat: (value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
jest.mock("lowlight", () => ({ common: {}, createLowlight: () => ({ registered: () => false }) }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/Facehash", () => ({
  Facehash: () => null,
  facehashInitials: (name: string) => name.slice(0, 1),
}));
jest.mock("@/components/blocks/data", () => ({ dataNodes: { uiCallout: () => null } }));
jest.mock("@/components/blocks/inputs", () => {
  const { Text } = require("react-native");
  const { useBlockUiPrimary } = require("@/components/blocks/core/primary");

  return {
    inputNodes: { uiForm: () => <Text>{`form:${useBlockUiPrimary()}`}</Text> },
  };
});
jest.mock("@/components/blocks/actions", () => {
  const { Text, View } = require("react-native");
  const { useActionScope, useBlockUiPrimary } = require("@/components/blocks/core/primary");

  return {
    actionNodes: {
      uiActions: ({ children }: { children: ReactNode }) => <View testID="zone">{children}</View>,
      uiButton: ({ node }: NodeRendererProps) => (
        <Text>{`${String(node.attrs?.label)}:${useBlockUiPrimary()}:${useActionScope()}`}</Text>
      ),
    },
  };
});

const text = (value: string) => ({ type: "text", text: value });

const uiText = (value: string) => ({ type: "uiText", content: [text(value)] });

const root = (...content: unknown[]) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content,
});

const section = (attrs: Record<string, unknown>, label: string) => ({
  type: "uiSection",
  attrs,
  content: [uiText(label)],
});

const actions = (...labels: ReadonlyArray<string>) => ({
  type: "uiActions",
  content: labels.map((label) => ({
    type: "uiButton",
    attrs: { buttonType: "link", label, href: "https://example.com" },
  })),
});

const header = (attrs: Record<string, unknown>, ...leading: unknown[]) => ({
  type: "uiHeader",
  attrs,
  content: [
    ...(leading.length > 0 ? [{ type: "uiHeaderLeading", content: leading }] : []),
    { type: "uiHeaderTitle", content: [text("Fix the deploy")] },
    { type: "uiHeaderTrailing", content: [text("Open")] },
  ],
});

const NO_SLOTS: ReadonlyArray<never> = [];

const INTERACTIVE_SESSION: BlockSession = {
  ...STATIC_SESSION,
  mode: { kind: "interactive" },
  writable: true,
};

interface FramedOptions {
  readonly tree: unknown;
  readonly frame?: BlockFrameHost;
  readonly slots?: ReadonlyArray<{ slot: string; tree: unknown }>;
  readonly session?: BlockSession;
}

const renderFramed = ({ tree, frame, slots = NO_SLOTS, session = STATIC_SESSION }: FramedOptions) =>
  render(
    <TiptapContentProvider onOpenLink={mockOpenLink}>
      <BlockScope
        session={session}
        store={new IntegrationBlockStore("block_1")}
        frame={frame ?? { bare: false, fromDevInstall: false }}
        audienceSlots={slots}
      >
        <BlockUiTree tree={tree} />
      </BlockScope>
    </TiptapContentProvider>,
  );

const spaces = (screen: ReturnType<typeof render>) =>
  screen.getAllByTestId(/^blockFlow-/).map((node) => node.props.testID);

type RenderedNode = ReturnType<ReturnType<typeof render>["getAllByText"]>[number];

const textContent = (node: RenderedNode): string =>
  node.children.map((child) => (typeof child === "string" ? child : textContent(child))).join("");

beforeEach(() => mockOpenLink.mockClear());

describe("BlockAttribution", () => {
  it.each([
    [undefined, "via an app"],
    [{ name: "Deployer" }, "via Deployer"],
    [{ name: "Deployer", workspace: "Acme" }, "via Deployer · Acme"],
  ])("labels %j as %s", (attribution, label) => {
    const screen = render(<BlockAttribution attribution={attribution} />);

    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.queryByText("Dev")).toBeNull();
  });

  it("marks another member's dev install", () => {
    const screen = render(<BlockAttribution attribution={{ name: "Deployer" }} fromDevInstall />);

    expect(screen.getByText("Dev")).toBeTruthy();
    expect(screen.getByLabelText("From a developer's test install")).toBeTruthy();
  });

  it("draws nothing for a block Reintersect's agent made", () => {
    const screen = render(<BlockAttribution attribution={{ name: "Reintersect", system: true }} />);

    expect(screen.toJSON()).toBeNull();
  });

  it("links to the attribution href and clamps the name to two lines", () => {
    const screen = render(
      <TiptapContentProvider onOpenLink={mockOpenLink}>
        <BlockAttribution attribution={{ name: "Deployer", href: "https://deployer.dev" }} />
      </TiptapContentProvider>,
    );

    fireEvent.press(screen.getByRole("link"));

    expect(mockOpenLink).toHaveBeenCalledWith("https://deployer.dev");
    expect(screen.getByText("via Deployer").props.numberOfLines).toBe(2);
  });
});

describe("uiBlock anatomy", () => {
  it("orders header, body, action zone and footer with their spacing roles", () => {
    const screen = renderFramed({
      tree: root(
        header({}),
        uiText("Intro"),
        section({ title: "Details" }, "Inside"),
        actions("Open run"),
        { type: "uiFooter", content: [uiText("Synced")] },
      ),
    });

    expect(
      screen.getAllByText(/^(Fix the deploy|Intro|Inside|Open run:.*|Synced)$/).map(textContent),
    ).toEqual(["Fix the deploy", "Intro", "Inside", "Open run:root:root", "Synced"]);
    expect(spaces(screen)).toEqual(["blockFlow-flow", "blockFlow-group", "blockFlow-none"]);
    expect(screen.getByTestId("blockZone-group")).toBeTruthy();
  });

  it("spaces a zone straight after the header as flow", () => {
    const screen = renderFramed({ tree: root(header({}), actions("Open run")) });

    expect(screen.queryAllByTestId(/^blockFlow-/)).toHaveLength(0);
    expect(screen.getByTestId("blockZone-flow")).toBeTruthy();
  });

  it("keeps renderer output index-aligned when a renderer draws nothing", () => {
    const screen = renderFramed({
      tree: root(
        uiText("Before"),
        { type: "uiCallout", content: [uiText("Hidden")] },
        uiText("After"),
      ),
    });
    const wrappers = screen.getAllByTestId(/^blockFlow-/);

    expect(spaces(screen)).toEqual(["blockFlow-none", "blockFlow-group", "blockFlow-group"]);
    expect(within(wrappers[0]).getByText("Before")).toBeTruthy();
    expect(within(wrappers[2]).getByText("After")).toBeTruthy();
  });

  it("drops edge and doubled dividers", () => {
    const divider = { type: "uiDivider" };
    const screen = renderFramed({
      tree: root(divider, uiText("One"), divider, divider, uiText("Two"), divider),
    });

    expect(spaces(screen)).toEqual(["blockFlow-none", "blockFlow-flow", "blockFlow-flow"]);
  });

  it("makes the form's submit primary only when there is no root zone", () => {
    const formOnly = renderFramed({
      tree: root(uiText("Book"), { type: "uiForm" }),
      session: INTERACTIVE_SESSION,
    });

    expect(formOnly.getByText("form:form")).toBeTruthy();

    const zoned = renderFramed({
      tree: root({ type: "uiForm" }, actions("Open run")),
      session: INTERACTIVE_SESSION,
    });

    expect(zoned.getByText("form:root")).toBeTruthy();
  });
});

describe("uiBlock frame", () => {
  it("shows the attribution footer on a framed block", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped")),
      frame: { attribution: { name: "Deployer" }, bare: false, fromDevInstall: true },
    });

    expect(screen.getByText("Shipped")).toBeTruthy();
    expect(screen.getByText("via Deployer")).toBeTruthy();
    expect(screen.getByText("Dev")).toBeTruthy();
  });

  it("shows the inactive app notice in the framed footer beside the attribution", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped")),
      frame: {
        attribution: { name: "Deployer" },
        bare: false,
        fromDevInstall: false,
        inactive: "uninstalled",
      },
    });

    expect(screen.getByText("via Deployer")).toBeTruthy();
    expect(
      within(screen.getByTestId("integrationBlockInactive")).getByText("Deployer was uninstalled"),
    ).toBeTruthy();
  });

  it("draws no footer at all for a block Reintersect's agent made", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped")),
      frame: {
        attribution: { name: "Reintersect", system: true },
        bare: false,
        fromDevInstall: false,
      },
    });

    expect(screen.getByText("Shipped")).toBeTruthy();
    expect(screen.queryByTestId("blockFooter")).toBeNull();
    expect(screen.queryByText(/^via /u)).toBeNull();
  });

  it("keeps the author footer and the inactive notice of an agent block without its attribution", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped"), { type: "uiFooter", content: [uiText("Synced")] }),
      frame: {
        attribution: { name: "Reintersect", system: true },
        bare: false,
        fromDevInstall: false,
        inactive: "retired",
      },
    });

    expect(within(screen.getByTestId("blockFooter")).getByText("Synced")).toBeTruthy();
    expect(screen.getByTestId("integrationBlockInactive")).toBeTruthy();
    expect(screen.queryByText(/^via /u)).toBeNull();
  });

  it("still attributes a third-party app's block", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped")),
      frame: {
        attribution: { name: "Deployer", system: false },
        bare: false,
        fromDevInstall: false,
      },
    });

    expect(within(screen.getByTestId("blockFooter")).getByText("via Deployer")).toBeTruthy();
  });

  it("drops the attribution from a bare block but keeps the app footer", () => {
    const screen = renderFramed({
      tree: root(uiText("Shipped"), { type: "uiFooter", content: [uiText("Synced")] }),
      frame: { attribution: { name: "Deployer" }, bare: true, fromDevInstall: false },
    });

    expect(screen.getByText("Synced")).toBeTruthy();
    expect(screen.queryByText("via Deployer")).toBeNull();
  });
});

describe("uiHeader", () => {
  it("opens the header link from the whole header", () => {
    const screen = renderFramed({ tree: root(header({ href: "https://example.com/pr/1" })) });

    fireEvent.press(screen.getByRole("link", { name: "Fix the deploy" }));

    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/pr/1");
    expect(screen.getByText("Open")).toBeTruthy();
  });

  it("is not a link without an href", () => {
    const screen = renderFramed({ tree: root(header({})) });

    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("heading", { name: "Fix the deploy" }).props["aria-level"]).toBe(3);
  });

  it("draws a leading status as a glyph that still speaks its state", () => {
    const screen = renderFramed({
      tree: root(header({}, { type: "uiStatus", attrs: { state: "running" } })),
    });

    expect(screen.getByLabelText("In progress")).toBeTruthy();
    expect(screen.queryByText("In progress")).toBeNull();
  });

  it("draws a leading person as an avatar named for screen readers", () => {
    const screen = renderFramed({
      tree: root(header({}, { type: "uiPerson", attrs: { name: "Ada Lovelace" } })),
    });

    expect(screen.getByLabelText("Ada Lovelace")).toBeTruthy();
    expect(screen.queryByText("Ada Lovelace")).toBeNull();
  });
});

describe("uiSection", () => {
  it("starts collapsed sections closed and toggles them from the summary", () => {
    const screen = renderFramed({
      tree: root(section({ title: "Details", collapsed: true }, "Hidden body")),
    });

    expect(screen.queryByText("Hidden body")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByText("Hidden body")).toBeTruthy();
  });

  it("shares open state between sections with the same handle", () => {
    const screen = renderFramed({
      tree: root(
        section({ handle: "s:logs", title: "Logs", collapsed: true }, "First copy"),
        section({ handle: "s:logs", collapsed: true }, "Second copy"),
      ),
    });

    expect(screen.queryByText("First copy")).toBeNull();
    expect(screen.queryByText("Second copy")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Logs" }));
    expect(screen.getByText("First copy")).toBeTruthy();
    expect(screen.getByText("Second copy")).toBeTruthy();
  });

  it("titles an open section one level below the header", () => {
    const screen = renderFramed({ tree: root(section({ title: "Summary" }, "Always shown")) });

    expect(screen.getByRole("heading", { name: "Summary" }).props["aria-level"]).toBe(4);
    expect(screen.getByText("Always shown")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("follows the host's heading base", () => {
    const screen = renderFramed({
      tree: root(section({ title: "Summary" }, "Always shown")),
      frame: { bare: true, fromDevInstall: false, headingBase: 2 },
    });

    expect(screen.getByRole("heading", { name: "Summary" }).props["aria-level"]).toBe(3);
  });
});

describe("uiAudienceSlot", () => {
  const slotTree = (...content: unknown[]) => root(...content);

  it("renders the viewer's slot tree in place", () => {
    const screen = renderFramed({
      tree: root(uiText("Everyone"), { type: "uiAudienceSlot", attrs: { slot: "mine" } }),
      slots: [{ slot: "mine", tree: slotTree(uiText("Only you")) }],
    });

    expect(screen.getByText("Everyone")).toBeTruthy();
    expect(screen.getByText("Only you")).toBeTruthy();
    expect(spaces(screen)).toEqual(["blockFlow-none", "blockFlow-flow", "blockFlow-none"]);
  });

  it("leaves no gap for a slot the viewer cannot see", () => {
    const screen = renderFramed({
      tree: root(
        uiText("Everyone"),
        { type: "uiAudienceSlot", attrs: { slot: "admins" } },
        uiText("After"),
      ),
      slots: [],
    });

    expect(spaces(screen)).toEqual(["blockFlow-none", "blockFlow-flow"]);
  });

  it("does not re-enter a slot from inside itself", () => {
    const screen = renderFramed({
      tree: root({ type: "uiAudienceSlot", attrs: { slot: "loop" } }),
      slots: [
        {
          slot: "loop",
          tree: slotTree(uiText("Once"), { type: "uiAudienceSlot", attrs: { slot: "loop" } }),
        },
      ],
    });

    expect(screen.getAllByText("Once")).toHaveLength(1);
  });

  it("treats a slot holding the zone as the root zone", () => {
    const screen = renderFramed({
      tree: root(uiText("Deploy"), { type: "uiAudienceSlot", attrs: { slot: "maintainers" } }),
      slots: [{ slot: "maintainers", tree: slotTree(actions("Merge")) }],
    });

    expect(screen.getByTestId("blockZone-group")).toBeTruthy();
    expect(screen.getByText("Merge:root:root")).toBeTruthy();
  });

  it("merges slot section defaults with the root's", () => {
    const screen = renderFramed({
      tree: root(section({ handle: "s:notes", title: "Notes" }, "Root notes"), {
        type: "uiAudienceSlot",
        attrs: { slot: "mine" },
      }),
      slots: [
        {
          slot: "mine",
          tree: slotTree(section({ handle: "s:notes", collapsed: true }, "Slot notes")),
        },
      ],
    });

    expect(screen.queryByText("Root notes")).toBeNull();
    expect(screen.queryByText("Slot notes")).toBeNull();
    fireEvent.press(screen.getByRole("button", { name: "Notes" }));
    expect(screen.getByText("Root notes")).toBeTruthy();
    expect(screen.getByText("Slot notes")).toBeTruthy();
  });
});
