import type {
  CodingToolName,
  CodingToolPartShape,
  FileChangeStatus,
} from "$lib/components/agents/parts/codingActivity";
import type { FileChangeEntry } from "$lib/components/agents/parts/codingFileChanges";
import type { ViewChainPart } from "$lib/components/agents/parts/types";
import type { HarnessToolPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { displayPath } from "$lib/components/agents/parts/codingActivity";
import { fileChangeHasHunks } from "$lib/components/agents/parts/codingFileChanges";
import { summarizeChanges } from "./harnessPatch";

interface HarnessCodingPartOptions {
  readonly part: HarnessToolPart;
  readonly tool: CodingToolName;
  readonly input: Readonly<Record<string, unknown>> | undefined;
  readonly output?: unknown;
}

interface HarnessFileChangePartOptions {
  readonly part: HarnessToolPart;
  readonly tool: CodingToolName;
  readonly input: Readonly<Record<string, unknown>> | undefined;
  readonly changes: ReadonlyArray<FileChangeEntry> | undefined;
}

const FILE_CHANGE_VERBS: Record<FileChangeStatus, () => string> = {
  created: m.agents_activity_file_created,
  deleted: m.agents_activity_file_deleted,
  modified: m.agents_activity_file_edited,
  renamed: m.agents_activity_file_renamed,
};

const asPart = (shape: CodingToolPartShape) => shape as ViewChainPart;

const changeSummary = (changes: ReadonlyArray<FileChangeEntry>) => {
  const [only] = changes;

  if (!(changes.length === 1 && only && !fileChangeHasHunks(only))) {
    return summarizeChanges(changes);
  }

  return `${FILE_CHANGE_VERBS[only.status]()} ${displayPath(only.path)}`;
};

export const isItemPreview = (part: HarnessToolPart) => part.hasDetail !== undefined;

export const harnessCodingPart = ({ part, tool, input, output }: HarnessCodingPartOptions) =>
  asPart({
    type: `tool-${tool}`,
    toolCallId: part.toolCallId,
    state: part.state,
    ...(input === undefined ? {} : { input }),
    ...(output === undefined ? {} : { output }),
    ...(part.errorText === undefined ? {} : { errorText: part.errorText }),
  });

export const harnessFileChangePart = ({
  part,
  tool,
  input,
  changes,
}: HarnessFileChangePartOptions) =>
  harnessCodingPart({
    part,
    tool,
    input,
    output:
      part.state === "output-available" && changes !== undefined
        ? { changes, summary: changeSummary(changes) }
        : undefined,
  });
