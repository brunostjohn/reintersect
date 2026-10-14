// i18n-ignore-file: storybook fixtures standing in for agent chats and direct messages
import type { AllParts } from "$lib/components/agents/parts/types";
import type { DmStoryMessage } from "$lib/components/dms/dmStoryFixtures";
import type { LabEvent, LabPerson } from "$lib/components/notificationsLab/types";
import type { AgentTranscript } from "./types";
import { Array, Option } from "effect";
import { dmStoryMessage } from "$lib/components/dms/dmStoryFixtures";

export const VIEWER: LabPerson = { id: "member-kai", name: "Kai", kind: "person" };

export const ANA: LabPerson = { id: "member-ana", name: "Ana Ruiz", kind: "person" };

export const MAYA: LabPerson = { id: "member-maya", name: "Maya Chen", kind: "person" };

const part = (value: unknown) => value as AllParts;

const step = part({ type: "step-start" });

const said = (text: string) => part({ type: "text", text, state: "done" });

const thought = (text: string) => part({ type: "reasoning", text, state: "done" });

const read = (toolCallId: string, path: string) =>
  part({
    type: "tool-read",
    toolCallId,
    state: "output-available",
    input: { file_path: path },
    output: {
      type: "text",
      file: { filePath: path, content: "", numLines: 1, startLine: 1, totalLines: 1 },
    },
    providerExecuted: true,
  });

const edit = (toolCallId: string, path: string, from: string, to: string) =>
  part({
    type: "tool-edit",
    toolCallId,
    state: "output-available",
    input: { file_path: path, old_string: from, new_string: to, replace_all: false },
    output: {
      filePath: path,
      oldString: from,
      newString: to,
      originalFile: `${from}\n`,
      structuredPatch: [
        { oldStart: 1, oldLines: 1, newStart: 1, newLines: 1, lines: [`-${from}`, `+${to}`] },
      ],
      userModified: false,
      replaceAll: false,
    },
    providerExecuted: true,
  });

interface ShellOptions {
  readonly toolCallId: string;
  readonly command: string;
  readonly description: string;
  readonly stdout?: string;
}

const shell = ({ toolCallId, command, description, stdout }: ShellOptions) =>
  part({
    type: "tool-bash",
    toolCallId,
    state: stdout === undefined ? "approval-requested" : "output-available",
    input: { command, description },
    ...(stdout === undefined
      ? {}
      : {
          output: {
            stdout,
            stderr: "",
            interrupted: false,
            isImage: false,
            noOutputExpected: false,
          },
        }),
    providerExecuted: true,
  });

export const PUSH_COMMAND = "git push origin notif-read-keys";

export const APPROVAL_TRANSCRIPT: AgentTranscript = {
  agent: "claudeCode",
  author: VIEWER,
  prompt:
    "Migrate the read keys for the four notification kinds that never clear, then push the branch so I can open a PR.",
  parts: [
    step,
    thought("The read keys live next to each notification definition. I'll read those first."),
    read("v2-read-1", "apps/background-jobs/src/notifications/readKeys.ts"),
    read("v2-read-2", "apps/background-jobs/src/notifications/circleChat/waitingOnYou.ts"),
    step,
    edit(
      "v2-edit-1",
      "apps/background-jobs/src/notifications/readKeys.ts",
      "readKeys: []",
      "readKeys: [conversationKey(postId)]",
    ),
    step,
    shell({
      toolCallId: "v2-test",
      command: "pnpm --filter @reintersect/background-jobs test notifications",
      description: "Run the notification tests",
      stdout: "Test Files  38 passed (38)\n     Tests  214 passed (214)",
    }),
    step,
    said(
      "Read keys are rewritten for all four kinds, and the 214 notification tests pass. I'd like to push `notif-read-keys` so you can open the PR.",
    ),
    step,
    shell({ toolCallId: "v2-push", command: PUSH_COMMAND, description: "Push the branch" }),
  ],
};

export const CHANGES_TRANSCRIPT: AgentTranscript = {
  agent: "claudeCode",
  author: VIEWER,
  prompt: "Stream Slack imports in chunks so big exports stop running out of memory.",
  parts: [
    step,
    read("v2-chunk-read", "apps/background-jobs/src/chatImport/slack/readExport.ts"),
    step,
    edit(
      "v2-chunk-edit",
      "apps/background-jobs/src/chatImport/slack/readExport.ts",
      "readAll(archive)",
      "readInChunks(archive, CHUNK_BYTES)",
    ),
    step,
    shell({
      toolCallId: "v2-chunk-test",
      command: "pnpm --filter @reintersect/background-jobs test chatImport",
      description: "Run the import tests",
      stdout: "Tests  61 passed (61)",
    }),
    step,
    said(
      "Imports now stream in 50 MB chunks. Peak memory on the Northwind export fell from 1.9 GB to 380 MB. Draft PR #2081 has the 6 changed files for your review.",
    ),
  ],
};

export const FAILED_TRANSCRIPT: AgentTranscript = {
  agent: "codex",
  author: VIEWER,
  prompt: "Find out why the calls e2e flakes on CI and fix it.",
  parts: [
    step,
    said(
      "I reproduced the flake 3 times in 20 runs. It only fails when the lobby mounts before the call row syncs.",
    ),
    step,
    said("Stopped: the sandbox hit its 60 minute limit while I was watching for a fourth failure."),
  ],
};

export const SHARED_TRANSCRIPT: AgentTranscript = {
  agent: "claudeCode",
  author: MAYA,
  prompt: "Pull September cancellations and downgrades from Stripe and map each one to its plan.",
  parts: [
    step,
    said("Pulling cancellations and downgrades from Stripe. 312 so far, mapped to 4 plans."),
  ],
};

export const SHARED_QUESTION =
  "@Kai which plans count as churned: only cancellations, or downgrades too?";

export const SHARED_ASKS_TRANSCRIPT: AgentTranscript = {
  ...SHARED_TRANSCRIPT,
  parts: [...SHARED_TRANSCRIPT.parts, step, said(SHARED_QUESTION)],
};

export const CHANGELOG_TRANSCRIPT: AgentTranscript = {
  agent: "reintersect",
  author: VIEWER,
  prompt: "Draft the October changelog from what we merged this month.",
  parts: [
    step,
    said(
      "Here's the October changelog: 9 entries from merged pull requests, grouped into Calls, Imports and Agents. The pricing change is left out until Thursday.",
    ),
  ],
};

const DM_START = Date.parse("2026-10-07T09:40:00Z");

const MINUTE = 60_000;

const dmMember = (person: LabPerson) => {
  const [firstName = person.name, lastName = ""] = person.name.split(" ");

  return {
    id: person.id,
    user: { firstName, lastName, image: null, imageTransformedAt: null },
  };
};

const DM_LINES = [
  { from: ANA, text: "Venue sent the contract back with our changes." },
  { from: ANA, text: "They moved the dinner to the terrace, same price." },
  { from: VIEWER, text: "Great, send it over when it's final." },
  { from: ANA, text: "Can you sign the Lisbon venue contract today? They hold the date until 5." },
] as const;

export const ANA_MESSAGES: ReadonlyArray<DmStoryMessage> = Array.map(
  DM_LINES,
  ({ from, text }, index) =>
    dmStoryMessage({
      id: `v2-dm-${index}`,
      from: dmMember(from),
      to: dmMember(from === ANA ? VIEWER : ANA),
      at: DM_START + index * 4 * MINUTE,
      text,
    }),
);

export const ANA_ASK = ANA_MESSAGES.at(-1)?.id ?? "v2-dm-3";

export const ANA_EVENTS: ReadonlyArray<LabEvent> = Array.filterMap(
  DM_LINES,
  ({ from, text }, index) =>
    from === ANA
      ? Option.some({
          kind: "message" as const,
          id: `v2-dm-${index}`,
          person: ANA,
          text,
          at: `9:${40 + index * 4}`,
          toYou: index === DM_LINES.length - 1,
        })
      : Option.none(),
);
