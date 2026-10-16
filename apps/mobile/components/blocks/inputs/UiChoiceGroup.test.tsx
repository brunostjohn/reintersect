/// <reference types="jest" />

import type {
  DispatchOutcome,
  IntegrationBlockTally,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { BlockFormHost, BlockSession } from "@/components/blocks/core/types";
import { formatBlockNumber } from "@reintersect/tiptap/isomorphic/blockUiView";
import { act, fireEvent, render } from "@testing-library/react-native";
import { BlockFormContext, BlockScope } from "@/components/blocks/core/context";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";
import { UiChoiceGroup } from "./UiChoiceGroup";

jest.mock("@reintersect/tiptap/react-native", () => ({ useTiptapContentOptions: () => ({}) }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), tap: jest.fn() } }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}), useResolvedScheme: () => "light" }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: MockText, View: MockView } = require("react-native");
  const Passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    Text: MockText,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: { Root: MockView, Trigger: Passthrough, Content: Passthrough },
  };
});

const VIEWER = { memberId: "me", name: "Ada Lovelace", imageUrl: undefined };
const OTHER = { memberId: "grace", name: "Grace Hopper", imageUrl: undefined };

const sessionWith = (overrides: Partial<BlockSession> = {}): BlockSession => ({
  mode: { kind: "interactive" },
  writable: true,
  block: { id: "block_1", revision: 1, final: false },
  viewer: VIEWER,
  viewerValue: () => undefined,
  tallies: () => undefined,
  setViewerValue: jest.fn(),
  dispatch: jest.fn(() => Promise.resolve<DispatchOutcome>({ status: "completed" })),
  search: jest.fn(() => Promise.resolve({ status: "failed" as const })),
  ...overrides,
});

const LUNCH = [
  { type: "uiChoice", attrs: { value: "pizza", label: "Pizza" } },
  { type: "uiChoice", attrs: { value: "salad", label: "Salad" } },
];

type RenderableNode = NodeRendererProps["node"];

const group = (
  attrs: Record<string, unknown>,
  content: ReadonlyArray<RenderableNode> = LUNCH,
): RenderableNode => ({
  type: "uiChoiceGroup",
  attrs: { input: "lunch", label: "Lunch", appearance: "list", results: "none", ...attrs },
  content: [...content],
});

interface ScopeOptions {
  readonly session: BlockSession;
  readonly store?: IntegrationBlockStore;
  readonly form?: BlockFormHost;
  readonly content?: ReadonlyArray<RenderableNode>;
}

const renderGroup = (
  attrs: Record<string, unknown>,
  { session, store = new IntegrationBlockStore("block_1"), form, content }: ScopeOptions,
) => {
  const wrap = (children: ReactNode) =>
    form ? <BlockFormContext value={form}>{children}</BlockFormContext> : children;

  return render(
    <BlockScope
      session={session}
      store={store}
      frame={{ bare: false, fromDevInstall: false }}
      audienceSlots={[]}
    >
      {wrap(<UiChoiceGroup node={group(attrs, content)} renderElement={() => null} />)}
    </BlockScope>,
  );
};

const checkedOf = (screen: ReturnType<typeof render>, value: string) =>
  screen.getByTestId(`choice-${value}`).props.accessibilityState.checked;

const resultOf = (screen: ReturnType<typeof render>, value: string) =>
  screen.getByTestId(`choice-${value}`).props.accessibilityValue?.text;

describe("UiChoiceGroup", () => {
  it("votes through the viewer's own value and shows it", () => {
    const session = sessionWith({ viewerValue: () => ["salad"] });
    const screen = renderGroup({ scope: "viewer" }, { session });

    expect(checkedOf(screen, "salad")).toBe(true);
    expect(checkedOf(screen, "pizza")).toBe(false);

    fireEvent.press(screen.getByTestId("choice-pizza"));

    expect(session.setViewerValue).toHaveBeenCalledWith("lunch", ["pizza"]);
    expect(session.dispatch).not.toHaveBeenCalled();
  });

  it("holds a shared draft while onChange runs and rolls it back on failure", async () => {
    const outcome: { resolve?: (value: DispatchOutcome) => void } = {};
    const session = sessionWith({
      dispatch: jest.fn(
        () =>
          new Promise<DispatchOutcome>((resolve) => {
            outcome.resolve = resolve;
          }),
      ),
    });
    const screen = renderGroup(
      { scope: "shared", value: ["pizza"], onChange: { ref: "a0" } },
      { session },
    );

    fireEvent.press(screen.getByTestId("choice-salad"));

    expect(checkedOf(screen, "salad")).toBe(true);
    expect(session.dispatch).toHaveBeenCalledWith("a0", { lunch: ["salad"] });

    await act(async () => outcome.resolve?.({ status: "failed", reason: "unavailable" }));

    expect(checkedOf(screen, "pizza")).toBe(true);
    expect(checkedOf(screen, "salad")).toBe(false);
    expect(screen.getByText("The app isn't responding. Try again in a moment.")).toBeTruthy();
  });

  it("writes the form store instead of voting or dispatching", () => {
    const session = sessionWith();
    const store = new IntegrationBlockStore("block_1");
    const form: BlockFormHost = {
      feedback: { clear: jest.fn(), fail: jest.fn(), report: jest.fn() },
      submitting: false,
      submit: jest.fn(),
    };
    const screen = renderGroup(
      { scope: "viewer", multiple: true, onChange: { ref: "a0" } },
      { session, store, form },
    );

    fireEvent.press(screen.getByTestId("choice-pizza"));
    fireEvent.press(screen.getByTestId("choice-salad"));
    fireEvent.press(screen.getByTestId("choice-pizza"));

    expect(store.choices("lunch")).toEqual(["salad"]);
    expect(session.setViewerValue).not.toHaveBeenCalled();
    expect(session.dispatch).not.toHaveBeenCalled();
  });

  it("shows the shared value read-only in a static block", () => {
    const screen = renderGroup(
      { scope: "shared", value: ["salad"], appearance: "chips" },
      { session: STATIC_SESSION },
    );

    expect(checkedOf(screen, "salad")).toBe(true);
    expect(screen.getByTestId("choice-salad").props.accessibilityRole).toBeUndefined();
  });

  it("counts the viewer's optimistic vote against host tallies", () => {
    const tallies: ReadonlyArray<IntegrationBlockTally> = [
      { input: "lunch", value: "pizza", count: 2, voters: [VIEWER, OTHER] },
    ];
    const screen = renderGroup(
      { scope: "viewer", results: "host" },
      { session: sessionWith({ viewerValue: () => ["salad"], tallies: () => tallies }) },
    );

    expect(resultOf(screen, "pizza")).toBe("1 response");
    expect(resultOf(screen, "salad")).toBe("1 response");
    expect(screen.getByText("2 people responded")).toBeTruthy();
    expect(screen.getByTestId("voter-me")).toBeTruthy();
  });

  it("waits for tallies before showing host results, holding the respondents row open", () => {
    const screen = renderGroup({ scope: "viewer", results: "host" }, { session: sessionWith() });

    expect(resultOf(screen, "pizza")).toBeUndefined();
    expect(screen.queryByText(/responded/u)).toBeNull();
    expect(screen.getByTestId("choiceRespondents")).toBeTruthy();
  });

  it("reserves no respondents row for anonymous multi-select tallies", () => {
    const screen = renderGroup(
      { scope: "viewer", results: "host", anonymous: true, multiple: true },
      { session: sessionWith() },
    );

    expect(screen.queryByTestId("choiceRespondents")).toBeNull();
  });

  it("marks the leading option once the block is final", () => {
    const tallies: ReadonlyArray<IntegrationBlockTally> = [
      { input: "lunch", value: "salad", count: 3, voters: [] },
      { input: "lunch", value: "pizza", count: 1, voters: [] },
    ];
    const screen = renderGroup(
      { scope: "viewer", results: "host", anonymous: true, appearance: "segmented" },
      {
        session: sessionWith({
          mode: { kind: "cannot-act", reason: "This block is closed" },
          writable: false,
          block: { id: "block_1", revision: 1, final: true },
          tallies: () => tallies,
        }),
      },
    );

    expect(resultOf(screen, "salad")).toBe("3 responses, Most responses");
    expect(resultOf(screen, "pizza")).toBe("1 response");
    expect(screen.getByText("This block is closed")).toBeTruthy();
    expect(screen.getByTestId("choice-salad").props.accessibilityState.disabled).toBe(true);
  });

  it("clears a single choice when the group is clearable", () => {
    const session = sessionWith({ viewerValue: () => ["pizza"] });
    const screen = renderGroup({ scope: "viewer", clearable: true }, { session });

    fireEvent.press(screen.getByText("Clear"));

    expect(session.setViewerValue).toHaveBeenCalledWith("lunch", []);
  });

  it("keeps a picked radio option picked", () => {
    const session = sessionWith({ viewerValue: () => ["pizza"] });
    const screen = renderGroup({ scope: "viewer" }, { session });

    fireEvent.press(screen.getByTestId("choice-pizza"));

    expect(session.setViewerValue).not.toHaveBeenCalled();
  });

  it("downgrades a segmented group of five options to a list", () => {
    const content = ["Mon", "Tue", "Wed", "Thu", "Fri"].map((day) => ({
      type: "uiChoice",
      attrs: { value: day.toLowerCase(), label: day, description: `${day} lunch` },
    }));
    const screen = renderGroup(
      { scope: "viewer", appearance: "segmented" },
      { session: sessionWith(), content },
    );

    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByText("Wed lunch")).toBeTruthy();
  });

  it("keeps a two-option segmented group segmented", () => {
    const content = LUNCH.map((choice) => ({
      ...choice,
      attrs: { ...choice.attrs, description: `${choice.attrs.label} today` },
    }));
    const screen = renderGroup(
      { scope: "viewer", appearance: "segmented" },
      { session: sessionWith(), content },
    );

    expect(screen.getAllByRole("radio")).toHaveLength(2);
    expect(screen.queryByText("Pizza today")).toBeNull();
  });

  it("formats large counts through the block number formatter", () => {
    const tallies: ReadonlyArray<IntegrationBlockTally> = [
      { input: "lunch", value: "pizza", count: 1_250_000, voters: [] },
    ];
    const screen = renderGroup(
      { scope: "viewer", results: "host", appearance: "chips" },
      { session: sessionWith({ tallies: () => tallies }) },
    );

    expect(
      screen.getByText(
        formatBlockNumber({ value: 1_250_000, density: "full", hydrated: true }).text,
      ),
    ).toBeTruthy();
  });

  it("ignores an author disabled flag", () => {
    const session = sessionWith();
    const screen = renderGroup({ scope: "viewer", disabled: true }, { session });

    expect(screen.getByTestId("choice-pizza").props.accessibilityState.disabled).toBe(false);

    fireEvent.press(screen.getByTestId("choice-pizza"));

    expect(session.setViewerValue).toHaveBeenCalledWith("lunch", ["pizza"]);
  });
});
