/// <reference types="jest" />

import { render } from "@testing-library/react-native";
import { AgentCompactionRow } from "./AgentCompactionRow";

jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@reintersect/ui-react-native", () => ({
  Text: require("react-native").Text,
  Icon: ({
    as: IconComponent,
    size,
  }: {
    as: React.ComponentType<{ size: number }>;
    size: number;
  }) => <IconComponent size={size} />,
}));
jest.mock("@reintersect/effect/schema", () => ({
  CompactionSystemEventDataSchema: require("effect").Schema.Union(
    require("effect").Schema.Struct({ status: require("effect").Schema.Literal("pending") }),
    require("effect").Schema.Struct({
      status: require("effect").Schema.Literal("done"),
      summary: require("effect").Schema.String,
      durationMs: require("effect").Schema.Number,
    }),
  ),
}));

it("shows a completed context checkpoint and its duration", () => {
  const screen = render(
    <AgentCompactionRow
      data={{ status: "done", summary: "condensed", durationMs: 5400 }}
      createdAt={Date.now() - 5400}
      working={false}
    />,
  );
  expect(screen.getByText(/Compacted context/)).toBeTruthy();
  expect(screen.getByText(/5s/)).toBeTruthy();
});

it("hides a stale pending checkpoint after generation ends", () => {
  const screen = render(
    <AgentCompactionRow
      data={{ status: "pending" }}
      createdAt={Date.now() - 1000}
      working={false}
    />,
  );
  expect(screen.queryByText(/Compacting context/)).toBeNull();
});
