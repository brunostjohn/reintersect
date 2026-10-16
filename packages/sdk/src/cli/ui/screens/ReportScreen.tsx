/** @jsxImportSource react */
import type { ResultReport } from "#cli/ui/types";
import { Box } from "ink";
import { Fields, Message, Notes } from "./parts";

export const ReportScreen = ({ title, fields, notes }: ResultReport) => (
  <Box flexDirection="column" gap={1}>
    <Message tone="success" text={title} />
    {fields.length === 0 ? null : <Fields fields={fields} />}
    {notes.length === 0 ? null : <Notes notes={notes} />}
  </Box>
);
