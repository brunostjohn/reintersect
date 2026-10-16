/** @jsxImportSource react */
import type { Atom } from "@effect-atom/atom-react";
import type { Palette } from "#cli/ui/palette";
import type { LogEntryView, LogLineView } from "#cli/ui/types";
import { useAtomValue } from "@effect-atom/atom-react";
import { Spinner } from "@inkjs/ui";
import { Match } from "effect";
import { Box, Static, Text } from "ink";
import { usePalette } from "#cli/ui/palette";
import { formatLogHeadline } from "#cli/ui/plainText";

export interface LogStreamState {
  readonly entries: ReadonlyArray<LogEntryView>;
  readonly following: boolean;
}

const levelColor = (palette: Palette, level: string) =>
  Match.value(level).pipe(
    Match.when("error", () => palette.danger),
    Match.when("warn", () => palette.warning),
    Match.orElse(() => undefined),
  );

const numbered = (lines: ReadonlyArray<LogLineView>) =>
  lines.map((line, position) => ({ id: `line-${position}`, line }));

export const LogEntryLines = ({ entry }: { readonly entry: LogEntryView }) => {
  const palette = usePalette();

  return (
    <Box flexDirection="column">
      <Text color={entry.outcome === "ok" ? undefined : palette.danger}>
        {formatLogHeadline(entry)}
      </Text>
      {numbered(entry.logs).map(({ id, line }) => (
        <Text key={id} color={levelColor(palette, line.level)} dimColor={line.level === "debug"}>
          {"  "}
          {line.level.padEnd(5)} {line.message}
        </Text>
      ))}
      {entry.exceptions.map(({ name, message }) => (
        <Text key={`${name}:${message}`} color={palette.danger}>
          {"  "}! {name}: {message}
        </Text>
      ))}
      {entry.truncated ? (
        <Text dimColor>{`  (${entry.droppedLogs} more lines were dropped)`}</Text>
      ) : null}
    </Box>
  );
};

const entryKey = (entry: LogEntryView) =>
  `${entry.receivedAt.toISOString()}:${entry.deliveryId ?? "route"}`;

export const LogStreamScreen = ({ atom }: { readonly atom: Atom.Atom<LogStreamState> }) => {
  const { entries, following } = useAtomValue(atom);

  return (
    <>
      <Static items={[...entries]}>
        {(entry) => <LogEntryLines key={entryKey(entry)} entry={entry} />}
      </Static>
      {following ? <Spinner label="Waiting for new logs. Press Ctrl+C to stop." /> : null}
    </>
  );
};
