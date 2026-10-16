import { clientTool } from "@reintersect/effect/ai/clientTool";
import { ConnectionToolkitSlug, CreateConnectionOutput } from "@reintersect/effect/schema";
import { Option, Schema } from "effect";

export { CreateConnectionOutput };

const McpConnectorId = Schema.String.pipe(
  Schema.annotations({
    description:
      "The connectorId an integration tool reported in its connection-required or scope-required result, copied exactly. Pass it instead of toolkitSlug.",
  }),
);

const McpConnectionScope = Schema.String.pipe(
  Schema.annotations({
    description:
      "The scope an integration tool reported as missing in its scope-required result, copied exactly. Pass it only with connectorId, to ask the member to grant more access.",
  }),
);

export const CreateConnectionInput = Schema.Struct({
  toolkitSlug: Schema.optional(ConnectionToolkitSlug),
  connectorId: Schema.optional(McpConnectorId),
  scope: Schema.optional(McpConnectionScope),
  purpose: Schema.String.pipe(
    Schema.annotations({
      description:
        'A lowercase verb phrase completing the sentence "To …", shown to the user under the title. It must start with a lowercase verb and carry no leading or trailing punctuation — for example "read the issues assigned to you this sprint", "post the summary to your #design channel", or "check which pull requests are waiting on you". Say what you will do with the access, in the user\'s own terms. Do not name the app: the title already does, so repeating it reads badly. Do not restate the user\'s request word for word, and never mention tool names, slugs, scopes, or APIs.',
    }),
  ),
}).pipe(
  Schema.filter(
    ({ toolkitSlug, connectorId, scope }) =>
      ((toolkitSlug === undefined) !== (connectorId === undefined) &&
        (scope === undefined || connectorId !== undefined)) ||
      "Pass exactly one of toolkitSlug or connectorId, and scope only together with connectorId.",
    { jsonSchema: {} },
  ),
);

export type CreateConnectionInput = typeof CreateConnectionInput.Type;

export const McpConnectionOutput = Schema.Union(
  Schema.Struct({
    connectorId: McpConnectorId,
    outcome: Schema.Literal("connected"),
  }).pipe(
    Schema.annotations({
      description:
        "The member connected the integration or granted the access. Retry the tool that asked for it.",
    }),
  ),
  Schema.Struct({
    connectorId: McpConnectorId,
    outcome: Schema.Literal("alreadyConnected"),
  }).pipe(
    Schema.annotations({
      description:
        "The integration was already connected with enough access. Retry the tool that asked for it.",
    }),
  ),
  Schema.Struct({
    connectorId: McpConnectorId,
    outcome: Schema.Literal("cancelled"),
  }).pipe(
    Schema.annotations({
      description:
        "The member declined. Do not ask again in this turn; continue without the integration and tell them what you cannot do.",
    }),
  ),
  Schema.Struct({
    connectorId: McpConnectorId,
    outcome: Schema.Literal("failed"),
    reason: Schema.String.pipe(
      Schema.annotations({
        description: "Short explanation of why connecting did not complete.",
      }),
    ),
  }).pipe(
    Schema.annotations({
      description:
        "Connecting started but did not complete. Report the reason and offer to try again.",
    }),
  ),
);

export const CreateConnectionResult = Schema.Union(CreateConnectionOutput, McpConnectionOutput);

export type CreateConnectionResult = typeof CreateConnectionResult.Type;

export type ConnectionTarget =
  | { readonly kind: "app"; readonly toolkitSlug: string }
  | { readonly kind: "mcp"; readonly connectorId: string; readonly scope?: string };

export const connectionTargetOf = ({
  toolkitSlug,
  connectorId,
  scope,
}: Pick<CreateConnectionInput, "toolkitSlug" | "connectorId" | "scope">): ConnectionTarget =>
  Option.match(Option.fromNullable(connectorId), {
    onNone: () => ({ kind: "app", toolkitSlug: toolkitSlug ?? "" }),
    onSome: (id) => ({ kind: "mcp", connectorId: id, ...(scope === undefined ? {} : { scope }) }),
  });

export const cancelledConnection = (input: CreateConnectionInput): CreateConnectionResult => {
  const target = connectionTargetOf(input);

  return target.kind === "mcp"
    ? { connectorId: target.connectorId, outcome: "cancelled" }
    : { toolkitSlug: target.toolkitSlug, outcome: "cancelled" };
};

export const createConnection = clientTool({
  description:
    'Ask the human user to connect a third-party app so you can use its tools. Use this the moment you discover you need an app that CheckConnections reports as missing or not ACTIVE, and before attempting any tool that depends on it — do not paste sign-in links into your reply, and do not ask the user to connect an app in prose. The app renders a consent card showing the app\'s logo, "Reintersect Agent would like to use <App>.", your `purpose` line, and Sign in / Cancel buttons. Signing in opens the app\'s OAuth flow in a new tab. Generation pauses until the user answers, and the result tells you what happened: "connected" (the app is now usable, retry what you were doing), "alreadyConnected" (it was connected all along), "cancelled" (the user declined — continue without that app and say what you cannot do), or "failed" (connecting broke; report the reason and offer to retry). Request one app per call. When an integration tool reports connection-required, pass its connectorId instead of toolkitSlug; when it reports scope-required, pass its connectorId and the scope it named so the member can grant more access.',
  inputSchema: CreateConnectionInput,
  outputSchema: CreateConnectionResult,
});

interface ConnectionPurposeSentenceOptions {
  readonly toolkitName: string;
  readonly purpose: string;
}

export const connectionPurposeSentence = ({
  toolkitName,
  purpose,
}: ConnectionPurposeSentenceOptions) => {
  const clause = purpose.trim().replace(/[.\s]+$/, "");

  if (clause === "") return `To use your ${toolkitName} account.`;

  return `To ${clause.charAt(0).toLowerCase()}${clause.slice(1)}.`;
};
