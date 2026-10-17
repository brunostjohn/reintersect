/// <reference types="jest" />

import { fireEvent, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { ListRowKeyContext, useListRowKey, useRowOwnedState, withListRowKey } from "./listRowKey";

interface Row {
  readonly id: string;
}

const RowKey = () => <Text>{useListRowKey() ?? "none"}</Text>;

const Owned = () => {
  const [value, setValue] = useRowOwnedState("initial");

  return <Text onPress={() => setValue("changed")}>{value}</Text>;
};

const rowProps = (item: Row, index: number) => ({
  item,
  index,
  data: [item],
  extraData: undefined,
  type: undefined,
});

describe("withListRowKey", () => {
  it("hands the row the key the list's own key extractor gives it", () => {
    const renderItem = withListRowKey(
      (row: Row, index: number) => `${row.id}@${index}`,
      () => <RowKey />,
    );
    const screen = render(renderItem(rowProps({ id: "a" }, 3)));

    expect(screen.getByText("a@3")).toBeTruthy();
  });

  it("resets row-owned state when a reused cell renders another row", () => {
    const renderItem = withListRowKey(
      (row: Row) => row.id,
      () => <Owned />,
    );
    const screen = render(renderItem(rowProps({ id: "a" }, 0)));

    fireEvent.press(screen.getByText("initial"));
    expect(screen.getByText("changed")).toBeTruthy();

    screen.rerender(renderItem(rowProps({ id: "b" }, 0)));

    expect(screen.getByText("initial")).toBeTruthy();
  });

  it("keeps row-owned state while the cell keeps its row", () => {
    const screen = render(
      <ListRowKeyContext.Provider value="a">
        <Owned />
      </ListRowKeyContext.Provider>,
    );

    fireEvent.press(screen.getByText("initial"));
    screen.rerender(
      <ListRowKeyContext.Provider value="a">
        <Owned />
      </ListRowKeyContext.Provider>,
    );

    expect(screen.getByText("changed")).toBeTruthy();
  });
});
