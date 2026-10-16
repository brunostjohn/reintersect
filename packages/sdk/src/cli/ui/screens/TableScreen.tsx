/** @jsxImportSource react */
import type { TableView } from "#cli/ui/types";
import { Box, Text } from "ink";

const widthOf = ({ rows }: TableView, key: string, title: string) =>
  Math.max(title.length, ...rows.map((row) => (row[key] ?? "").length));

export const TableScreen = (table: TableView) =>
  table.rows.length === 0 ? (
    <Text dimColor>{table.empty}</Text>
  ) : (
    <Box flexDirection="column">
      <Box gap={2}>
        {table.columns.map(({ key, title }) => (
          <Box key={key} width={widthOf(table, key, title)}>
            <Text bold>{title}</Text>
          </Box>
        ))}
      </Box>
      {table.rows.map((row) => (
        <Box key={JSON.stringify(row)} gap={2}>
          {table.columns.map(({ key, title }) => (
            <Box key={key} width={widthOf(table, key, title)}>
              <Text>{row[key] ?? ""}</Text>
            </Box>
          ))}
        </Box>
      ))}
    </Box>
  );
