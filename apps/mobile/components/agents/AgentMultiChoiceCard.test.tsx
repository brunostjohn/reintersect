/// <reference types="jest" />

import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AgentMultiChoiceCard } from "./AgentMultiChoiceCard";

jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  THEME: jest.requireActual("@reintersect/ui-react-native/theme").THEME,
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));

it("keeps a typed answer editable when submitting the client tool fails", async () => {
  const onAnswer = jest
    .fn()
    .mockRejectedValueOnce(new Error("Network unavailable"))
    .mockResolvedValueOnce(undefined);
  const part = {
    type: "tool-multiChoice",
    state: "input-available",
    toolCallId: "call-1",
    input: { questions: [{ title: "Proceed?", replies: [] }] },
  };
  const screen = render(<AgentMultiChoiceCard part={part as never} onAnswer={onAnswer} />);
  const input = screen.getByPlaceholderText("Answer in your own words…");
  fireEvent.changeText(input, "Keep this answer");
  fireEvent.press(screen.getByText("Done"));

  await waitFor(() =>
    expect(screen.getByText("Couldn't submit your answer. Try again.")).toBeTruthy(),
  );
  expect(screen.getByPlaceholderText("Answer in your own words…").props.value).toBe(
    "Keep this answer",
  );

  fireEvent.press(screen.getByText("Done"));
  await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(2));
  expect(onAnswer.mock.calls[1]?.[0].answers[0]).toEqual({
    question: "Proceed?",
    selected: "userTyped",
    answer: "Keep this answer",
  });
  expect(onAnswer.mock.calls[1]?.[1]).toBe(true);
});

it("skips every question when the card is closed", async () => {
  const onAnswer = jest.fn().mockResolvedValue(undefined);
  const part = {
    type: "tool-multiChoice",
    state: "input-available",
    toolCallId: "call-2",
    input: {
      questions: [
        { title: "Which inbox?", replies: [{ reply: "Work" }, { reply: "Personal" }] },
        { title: "How long?", replies: [{ reply: "Short" }] },
      ],
    },
  };
  const screen = render(<AgentMultiChoiceCard part={part as never} onAnswer={onAnswer} />);
  fireEvent.press(screen.getByLabelText("Skip all questions"));

  await waitFor(() => expect(onAnswer).toHaveBeenCalledTimes(1));
  expect(onAnswer.mock.calls[0]?.[0].answers).toEqual([
    { question: "Which inbox?", selected: "skipped" },
    { question: "How long?", selected: "skipped" },
  ]);
  expect(onAnswer.mock.calls[0]?.[1]).toBe(false);
});
