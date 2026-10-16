/** @jsxImportSource react */
import type { Palette } from "#cli/ui/palette";
import type { CheckFinding, CheckReport, FindingSeverity } from "#cli/ui/types";
import { Box, Text } from "ink";
import { usePalette } from "#cli/ui/palette";
import { findingLocation, findingsSummary } from "#cli/ui/plainText";

const GROUPS = [
  { severity: "error", title: "Errors" },
  { severity: "warning", title: "Warnings" },
  { severity: "info", title: "Notes" },
] as const satisfies ReadonlyArray<{ severity: FindingSeverity; title: string }>;

const severityColor = (palette: Palette, severity: FindingSeverity) =>
  ({ error: palette.danger, warning: palette.warning, info: palette.accent })[severity];

const findingKey = (finding: CheckFinding) =>
  `${finding.code}:${findingLocation(finding)}:${finding.message}`;

const Finding = ({ finding }: { readonly finding: CheckFinding }) => (
  <Box flexDirection="column" paddingLeft={2}>
    <Box gap={2}>
      {finding.file === undefined ? null : <Text bold>{findingLocation(finding)}</Text>}
      <Text>{finding.message}</Text>
      <Text dimColor>{finding.code}</Text>
    </Box>
    {finding.hint === undefined ? null : <Text dimColor>{finding.hint}</Text>}
  </Box>
);

export const FindingsScreen = (report: CheckReport) => {
  const palette = usePalette();
  const failed = report.findings.some(({ severity }) => severity === "error");

  return (
    <Box flexDirection="column" gap={1}>
      {GROUPS.map(({ severity, title }) => {
        const findings = report.findings.filter((finding) => finding.severity === severity);

        return findings.length === 0 ? null : (
          <Box key={severity} flexDirection="column">
            <Text bold color={severityColor(palette, severity)}>
              {title}
            </Text>
            {findings.map((finding) => (
              <Finding key={findingKey(finding)} finding={finding} />
            ))}
          </Box>
        );
      })}
      <Text bold color={failed ? palette.danger : palette.success}>
        {findingsSummary(report)}
      </Text>
    </Box>
  );
};
