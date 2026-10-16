/// <reference types="jest" />

import type { DispatchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type { BlockSession } from "@/components/blocks/core/types";
import type { NativeMenuItem } from "@/components/native/types";
import { formatBoundary } from "@reintersect/tiptap/isomorphic/blockUiView";
import { act, fireEvent, render } from "@testing-library/react-native";
import { Pressable } from "react-native";
import { BlockScope, useBlockForm } from "@/components/blocks/core/context";
import { useActionScope } from "@/components/blocks/core/primary";
import { IntegrationBlockStore } from "@/components/blocks/core/store";
import { UiDateTimePicker } from "./UiDateTimePicker";
import { UiForm } from "./UiForm";
import { UiTextInput } from "./UiTextInput";
import { UiToggle } from "./UiToggle";

jest.mock("@reintersect/tiptap/react-native", () => ({ useTiptapContentOptions: () => ({}) }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), tap: jest.fn() } }));
jest.mock("@/lib/optionalNativeModule", () => ({ loadOptionalModule: () => null }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}), useResolvedScheme: () => "light" }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: MockText, TextInput: MockTextInput, View: MockView } = require("react-native");
  const Passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    Text: MockText,
    Input: MockTextInput,
    Textarea: MockTextInput,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    hslWithAlpha: () => "",
    Tooltip: { Root: MockView, Trigger: Passthrough, Content: Passthrough },
  };
});
jest.mock("@/components/menus/NativeDropdown", () => {
  const { Pressable: MockPressable, Text: MockText, View: MockView } = require("react-native");

  return {
    NativeDropdown: ({
      items,
      children,
    }: {
      items: ReadonlyArray<NativeMenuItem>;
      children: ReactNode;
    }) => (
      <MockView>
        {children}
        {items.map((item) => (
          <MockPressable key={item.label} testID={`menu-${item.label}`} onPress={item.onPress}>
            <MockText>{item.label}</MockText>
          </MockPressable>
        ))}
      </MockView>
    ),
  };
});

const DAY = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

const dayItem = (month: number, day: number) =>
  `menu-${DAY.format(new Date(2026, month - 1, day, 12))}`;

const node = (type: string, attrs: Record<string, unknown>) => ({ type, attrs });

const TITLE = node("uiTextInput", {
  input: "title",
  label: "Title",
  required: true,
  maxLength: 10,
});
const DAY_FIELD = node("uiDateTimePicker", {
  input: "day",
  label: "Day",
  mode: "date",
  required: true,
  min: "2026-10-05",
  max: "2026-10-06",
});
const NOTIFY = node("uiToggle", { input: "notify", label: "Notify me", scope: "viewer" });
const ZONE = {
  type: "uiActions",
  content: [node("uiButton", { buttonType: "submit", label: "Send" })],
};
const FORM = {
  type: "uiForm",
  attrs: { action: { ref: "a9" } },
  content: [TITLE, DAY_FIELD, NOTIFY, ZONE],
};

const sessionWith = (overrides: Partial<BlockSession> = {}): BlockSession => ({
  mode: { kind: "interactive" },
  writable: true,
  block: { id: "block_1", revision: 1, final: false },
  viewer: { memberId: "me", name: "Ada Lovelace", imageUrl: undefined },
  viewerValue: () => undefined,
  tallies: () => undefined,
  setViewerValue: jest.fn(),
  dispatch: jest.fn(() => Promise.resolve<DispatchOutcome>({ status: "completed" })),
  search: jest.fn(() => Promise.resolve({ status: "failed" as const })),
  ...overrides,
});

const SubmitProbe = () => {
  const form = useBlockForm();
  const scope = useActionScope();

  return <Pressable testID="submit" accessibilityHint={scope} onPress={() => form?.submit()} />;
};

const renderInBlock = (session: BlockSession, children: ReactNode) =>
  render(
    <BlockScope
      session={session}
      store={new IntegrationBlockStore("block_1")}
      frame={{ bare: false, fromDevInstall: false }}
      audienceSlots={[]}
    >
      {children}
    </BlockScope>,
  );

const none = () => null;

const renderForm = (session: BlockSession) =>
  renderInBlock(
    session,
    <UiForm node={FORM} renderElement={none}>
      <UiTextInput node={TITLE} renderElement={none} />
      <UiDateTimePicker node={DAY_FIELD} renderElement={none} />
      <UiToggle node={NOTIFY} renderElement={none} />
      <SubmitProbe />
    </UiForm>,
  );

describe("UiForm", () => {
  it("gives its zone the form action scope and spaces it as the form's last row", () => {
    const screen = renderForm(sessionWith());

    expect(screen.getByTestId("submit").props.accessibilityHint).toBe("form");
    expect(screen.getAllByTestId(/^blockFlow-/u).map((row) => row.props.testID)).toEqual([
      "blockFlow-none",
      "blockFlow-flow",
      "blockFlow-flow",
      "blockFlow-flow",
    ]);
  });

  it("renders nothing in a static block", () => {
    const screen = renderForm({ ...sessionWith(), mode: { kind: "static" }, writable: false });

    expect(screen.toJSON()).toBeNull();
  });

  it("flags required fields before dispatching anything", async () => {
    const session = sessionWith();
    const screen = renderForm(session);

    await act(async () => fireEvent.press(screen.getByTestId("submit")));

    expect(screen.getByText("Fill in this field.")).toBeTruthy();
    expect(screen.getByText("Pick a date.")).toBeTruthy();
    expect(session.dispatch).not.toHaveBeenCalled();

    fireEvent.changeText(screen.getByTestId("textInput-title"), "Lunch");

    expect(screen.queryByText("Fill in this field.")).toBeNull();
  });

  it("dispatches the collected values and routes field errors", async () => {
    const session = sessionWith({
      dispatch: jest.fn(() =>
        Promise.resolve<DispatchOutcome>({
          status: "completed",
          fieldErrors: { title: "Already taken", budget: "Over the team budget" },
        }),
      ),
    });
    const screen = renderForm(session);

    fireEvent.changeText(screen.getByTestId("textInput-title"), "Lunch");
    fireEvent.press(screen.getByTestId(dayItem(10, 6)));
    fireEvent(screen.getByTestId("toggle-notify"), "valueChange", true);
    await act(async () => fireEvent.press(screen.getByTestId("submit")));

    expect(session.setViewerValue).not.toHaveBeenCalled();
    expect(session.dispatch).toHaveBeenCalledWith("a9", {
      title: "Lunch",
      day: "2026-10-06",
      notify: true,
    });
    expect(screen.getByText("Already taken")).toBeTruthy();
    expect(screen.getByText("Over the team budget")).toBeTruthy();
  });

  it("resets the fields and shows the notice once the action succeeds", async () => {
    const session = sessionWith({
      dispatch: jest.fn(() =>
        Promise.resolve<DispatchOutcome>({
          status: "completed",
          notice: { tone: "success", text: "Booked" },
        }),
      ),
    });
    const screen = renderForm(session);

    fireEvent.changeText(screen.getByTestId("textInput-title"), "Lunch");
    fireEvent.press(screen.getByTestId(dayItem(10, 5)));
    await act(async () => fireEvent.press(screen.getByTestId("submit")));

    expect(screen.getByText("Booked")).toBeTruthy();
    expect(screen.getByTestId("textInput-title").props.value).toBe("");
    expect(screen.getByLabelText("Day").props.accessibilityValue.text).toBe("Pick a date");
  });

  it("reports a failed dispatch in the form footnote", async () => {
    const session = sessionWith({
      dispatch: jest.fn(() =>
        Promise.resolve<DispatchOutcome>({ status: "failed", reason: "stale" }),
      ),
    });
    const screen = renderForm(session);

    fireEvent.changeText(screen.getByTestId("textInput-title"), "Lunch");
    fireEvent.press(screen.getByTestId(dayItem(10, 5)));
    await act(async () => fireEvent.press(screen.getByTestId("submit")));

    expect(screen.getByText("This block just changed. Try again.")).toBeTruthy();
    expect(screen.getByTestId("textInput-title").props.value).toBe("Lunch");
  });

  it("shows the cannot-act reason once for the whole form", () => {
    const screen = renderForm(
      sessionWith({
        mode: { kind: "cannot-act", reason: "This block is closed" },
        writable: false,
      }),
    );

    expect(screen.getAllByText("This block is closed")).toHaveLength(1);
    expect(screen.getByTestId("textInput-title").props.editable).toBe(false);
  });
});

describe("UiDateTimePicker", () => {
  it("rejects a day after the latest allowed date", () => {
    const screen = renderInBlock(
      sessionWith(),
      <UiDateTimePicker node={DAY_FIELD} renderElement={none} />,
    );

    fireEvent.press(screen.getByTestId(dayItem(10, 7)));

    expect(
      screen.getByText(
        `Pick a date on or before ${formatBoundary(new Date(2026, 9, 6, 12), true)}.`,
      ),
    ).toBeTruthy();
  });

  it("rejects a time before the earliest allowed moment", () => {
    const min = new Date(2026, 9, 5, 18, 0);
    const field = node("uiDateTimePicker", {
      input: "start",
      label: "Starts",
      mode: "datetime",
      min: min.toISOString(),
    });
    const screen = renderInBlock(
      sessionWith(),
      <UiDateTimePicker node={field} renderElement={none} />,
    );

    fireEvent.press(screen.getByTestId(dayItem(10, 5)));

    expect(screen.getByText(`Pick a date on or after ${formatBoundary(min, false)}.`)).toBeTruthy();
  });

  it("clears an optional date", () => {
    const field = node("uiDateTimePicker", {
      input: "day",
      label: "Day",
      mode: "date",
      value: "2026-10-08",
    });
    const screen = renderInBlock(
      sessionWith(),
      <UiDateTimePicker node={field} renderElement={none} />,
    );

    expect(screen.getByLabelText("Day").props.accessibilityValue.text).not.toBe("Pick a date");

    fireEvent.press(screen.getByText("Clear"));

    expect(screen.getByLabelText("Day").props.accessibilityValue.text).toBe("Pick a date");
    expect(screen.queryByText("Clear")).toBeNull();
  });
});

describe("UiTextInput", () => {
  it("ignores an author disabled flag and always shows its label", () => {
    const field = node("uiTextInput", {
      input: "title",
      label: "Title",
      disabled: true,
      labelHidden: true,
    });
    const screen = renderInBlock(sessionWith(), <UiTextInput node={field} renderElement={none} />);

    expect(screen.getByText("Title")).toBeTruthy();
    expect(screen.getByTestId("textInput-title").props.editable).toBe(true);
  });

  it("shows the counter from 80% of the limit", () => {
    const screen = renderInBlock(sessionWith(), <UiTextInput node={TITLE} renderElement={none} />);

    fireEvent.changeText(screen.getByTestId("textInput-title"), "abcdefg");
    expect(screen.queryByText("7/10")).toBeNull();

    fireEvent.changeText(screen.getByTestId("textInput-title"), "abcdefgh");
    expect(screen.getByText("8/10")).toBeTruthy();
  });
});

describe("UiToggle", () => {
  it("rolls a shared toggle back when onChange fails", async () => {
    const session = sessionWith({
      dispatch: jest.fn(() =>
        Promise.resolve<DispatchOutcome>({ status: "failed", reason: "forbidden" }),
      ),
    });
    const toggle = node("uiToggle", {
      input: "autoPromote",
      label: "Promote automatically",
      scope: "shared",
      onChange: { ref: "a0" },
    });
    const screen = renderInBlock(session, <UiToggle node={toggle} renderElement={none} />);

    await act(async () => fireEvent(screen.getByTestId("toggle-autoPromote"), "valueChange", true));

    expect(session.dispatch).toHaveBeenCalledWith("a0", { autoPromote: true });
    expect(screen.getByTestId("toggle-autoPromote").props.value).toBe(false);
    expect(
      screen.getByText("You can't do that here. Ask whoever added this block for access."),
    ).toBeTruthy();
  });

  it("stores a viewer toggle as the viewer's own value", () => {
    const session = sessionWith();
    const screen = renderInBlock(session, <UiToggle node={NOTIFY} renderElement={none} />);

    fireEvent(screen.getByTestId("toggle-notify"), "valueChange", true);

    expect(session.setViewerValue).toHaveBeenCalledWith("notify", true);
    expect(screen.getByTestId("toggle-notify").props.value).toBe(true);
  });
});
