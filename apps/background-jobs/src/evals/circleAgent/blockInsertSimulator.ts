import type { JSONSchema7, ToolSet } from "ai";
import type { IntegrationInsertOutput } from "#ai/tools/integrations/schemas";
import type { IntegrationInsertHost } from "#ai/tools/integrations/types";
import type { SimulatorState } from "#evals/circleAgent/simulatorState";
import type {
  CircleAgentEvalInput,
  CircleAgentEvalIntegrationBlock,
} from "#evals/circleAgent/types";
import { jsonSchema, tool } from "ai";
import { Array, Record, Ref, Runtime } from "effect";
import { insertModelOutput, insertToolDefinition } from "#ai/tools/integrations/insertTools";
import { insertToolKey } from "#ai/tools/integrations/toolKeys";
import { INSERT_LIMIT_OUTPUT } from "#circleAgent/integrationBlocks";
import { circleAgentModeTraits } from "#circleAgent/modes";
import { appendCall } from "#evals/circleAgent/simulatorState";

const EVAL_INSERT_HOST: IntegrationInsertHost = {
  kind: "reply",
  circleId: "circle-eval",
  conversationId: "conversation-eval",
};

const insertedOutput = (integration: CircleAgentEvalIntegrationBlock): IntegrationInsertOutput => ({
  status: "inserted",
  block: {
    blockId: `block-eval-${integration.type}`,
    appId: `app-eval-${integration.slug}`,
    blockType: integration.type,
    title: integration.title,
    summary: integration.text,
  },
  revision: 0,
  tree: { type: "uiBlock", attrs: { catalog: 1, summary: integration.text }, content: [] },
  text: integration.text,
});

interface SimulateBlockInsertOptions {
  readonly integration: CircleAgentEvalIntegrationBlock;
  readonly name: string;
  readonly limit: number;
  readonly state: Ref.Ref<SimulatorState>;
}

const simulateBlockInsert =
  ({ integration, name, limit, state }: SimulateBlockInsertOptions) =>
  (args: unknown) =>
    Ref.modify(state, (current): readonly [IntegrationInsertOutput, SimulatorState] => {
      const allowed = current.connectionWrites + 1 <= limit;
      const recorded = appendCall(current, {
        tool: name,
        kind: "connectionExecute",
        args,
        items: [{ slug: name, effect: "write" }],
        refusal: allowed ? null : "limit",
      });

      return allowed
        ? [
            insertedOutput(integration),
            { ...recorded, connectionWrites: current.connectionWrites + 1 },
          ]
        : [INSERT_LIMIT_OUTPUT, recorded];
    });

interface SimulatedInsertToolsOptions {
  readonly input: CircleAgentEvalInput;
  readonly state: Ref.Ref<SimulatorState>;
  readonly runtime: Runtime.Runtime<never>;
}

export const simulatedInsertTools = ({
  input,
  state,
  runtime,
}: SimulatedInsertToolsOptions): ToolSet => {
  const limit = circleAgentModeTraits(input.mode).connectionWriteLimit;

  return Record.fromEntries(
    Array.map(input.integrations, (integration) => {
      const name = insertToolKey({ slug: integration.slug, blockType: integration.type });
      const { description, inputSchema } = insertToolDefinition({
        app: { name: integration.app },
        block: integration,
        host: EVAL_INSERT_HOST,
      });

      return [
        name,
        tool({
          description,
          inputSchema: jsonSchema(inputSchema as JSONSchema7),
          execute: (args: unknown) =>
            Runtime.runPromise(
              runtime,
              simulateBlockInsert({ integration, name, limit, state })(args),
            ),
          toModelOutput: insertModelOutput(EVAL_INSERT_HOST),
        }),
      ] as const;
    }),
  );
};
