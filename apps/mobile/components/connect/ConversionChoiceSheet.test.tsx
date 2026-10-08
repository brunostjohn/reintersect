/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import type { ReactNode } from "react";
import type { CurrentConversion } from "./types";
import { m } from "@reintersect/copy/messages";
import { fireEvent, render } from "@testing-library/react-native";
import { Context, Effect } from "effect";
import { ConversionChoiceSheet } from "./ConversionChoiceSheet";

interface CapturedMutation {
  mutationFn: (choice: string) => Effect.Effect<{ choice: string }, never, unknown>;
  onSuccess: (result: { choice: string }) => void;
}

const mockMutate = jest.fn();
const mockToast = jest.fn();
const mockCaptured: { options?: CapturedMutation } = {};

jest.mock("ics", () => ({ createEvent: jest.fn() }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Pressable, Text } = require("react-native") as typeof import("react-native");
  return {
    Button: Pressable,
    Text,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("@/components/native/GlassSheet", () => ({
  GlassSheet: ({ open, children }: { open: boolean; children: ReactNode }) =>
    open ? children : null,
}));
jest.mock("./ConversionChoiceGlyph", () => ({ ConversionChoiceGlyph: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockToast(toast) }));
jest.mock("@/lib/effect/client", () => ({
  eq: { mutationOptions: (options: unknown) => options },
}));
jest.mock("@/lib/effect/rpc", () => ({
  ConnectRPCClient: require("effect").Context.GenericTag("ConnectRPCClient"),
}));
jest.mock("@tanstack/react-query", () => ({
  useMutation: (options: CapturedMutation) => {
    mockCaptured.options = options;
    return { error: null, isPending: false, mutate: mockMutate, reset: jest.fn() };
  },
}));

const CONVERSION: CurrentConversion = {
  channel: "#ext-review-v9",
  endsAt: Date.UTC(2026, 9, 17, 12),
  peerId: "peer-own",
  phase: "open",
  provider: "slack",
};

const renderSheet = (onClose = jest.fn()) =>
  render(
    <ConversionChoiceSheet
      open
      initialChoice="reintersect"
      conversion={CONVERSION}
      deadline="Saturday, October 17"
      onClose={onClose}
    />,
  );

beforeEach(() => {
  mockMutate.mockReset();
  mockToast.mockReset();
});

it("submits the option the admin picked", () => {
  const screen = renderSheet();

  expect(screen.getAllByText(m.connect_conversion_transition_stay())).toHaveLength(1);
  fireEvent.press(screen.getByTestId("connectConversionOption-stay"));
  expect(screen.getAllByText(m.connect_conversion_transition_stay())).toHaveLength(2);
  fireEvent.press(screen.getByTestId("connectConversionConfirm"));

  expect(mockMutate).toHaveBeenCalledWith("stay");
});

it("sends the choice for this copy's peer through ChooseConversionPath", async () => {
  renderSheet();
  const choose = jest.fn((payload: { choice: string }) =>
    Effect.succeed({ choice: payload.choice }),
  );
  const Client = Context.GenericTag<{ ChooseConversionPath: typeof choose }>("ConnectRPCClient");
  const run = mockCaptured.options?.mutationFn("reintersect") ?? Effect.die("missing");

  const result = await Effect.runPromise(
    Effect.provideService(run as Effect.Effect<{ choice: string }>, Client, {
      ChooseConversionPath: choose,
    }),
  );

  expect(choose).toHaveBeenCalledWith({ choice: "reintersect", peerId: "peer-own" });
  expect(result).toEqual({ choice: "reintersect" });
});

it("confirms the outcome and closes once the choice is saved", () => {
  const onClose = jest.fn();
  renderSheet(onClose);

  mockCaptured.options?.onSuccess({ choice: "stay" });

  expect(mockToast).toHaveBeenCalledWith({
    kind: "success",
    title: m.connect_conversion_chosen_slack(),
  });
  expect(onClose).toHaveBeenCalled();
});
