import type {
  ComposioManagedConnection,
  ComposioMultiExecuteToolResult,
  ComposioWaitConnection,
  ConnectorGetToolSchemasOutput,
  ConnectorMetaToolName,
  ConnectorMetaToolPart,
  ConnectorSearchToolsOutput,
  ConnectorSearchToolsQuery,
} from "./index";
import { describe, expectTypeOf, it } from "vitest";

type ExpectedMetaToolName =
  | "SearchConnectorTools"
  | "GetConnectorToolSchemas"
  | "ManageConnections"
  | "WaitForConnections"
  | "ExecuteConnectorTools"
  | "ConnectorWorkbenchShell"
  | "ConnectorWorkbench";

const assertMetaToolNarrowing = (part: ConnectorMetaToolPart) => {
  if (part.state !== "output-available") return;

  switch (part.type) {
    case "tool-SearchConnectorTools":
      expectTypeOf(part.input.queries).toEqualTypeOf<ConnectorSearchToolsQuery[]>();
      expectTypeOf(part.input.toolkits).toEqualTypeOf<string[] | undefined>();
      expectTypeOf(part.output).toEqualTypeOf<ConnectorSearchToolsOutput>();
      break;
    case "tool-GetConnectorToolSchemas":
      expectTypeOf(part.input.tool_slugs).toEqualTypeOf<string[]>();
      expectTypeOf(part.output).toEqualTypeOf<ConnectorGetToolSchemasOutput>();
      break;
    case "tool-ManageConnections":
      expectTypeOf(part.input.toolkits).toEqualTypeOf<string[]>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<
        Record<string, ComposioManagedConnection>
      >();
      break;
    case "tool-WaitForConnections":
      expectTypeOf(part.input.mode).toEqualTypeOf<"any" | "all" | undefined>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<
        Record<string, ComposioWaitConnection>
      >();
      break;
    case "tool-ExecuteConnectorTools":
      expectTypeOf(part.input.sync_response_to_workbench).toEqualTypeOf<boolean | undefined>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<ComposioMultiExecuteToolResult[]>();
      break;
    case "tool-ConnectorWorkbenchShell":
      expectTypeOf(part.input.command).toEqualTypeOf<string>();
      expectTypeOf(part.output.data.stdout).toEqualTypeOf<string>();
      break;
    case "tool-ConnectorWorkbench":
      expectTypeOf(part.input.code_to_execute).toEqualTypeOf<string>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<string>();
      break;
    default: {
      const exhaustive: never = part;
      return exhaustive;
    }
  }
};

describe("connector AI exports", () => {
  it("keeps all product-neutral meta-tool names and their parts statically narrow", () => {
    expectTypeOf<ConnectorMetaToolName>().toEqualTypeOf<ExpectedMetaToolName>();
    expectTypeOf(assertMetaToolNarrowing).toBeFunction();
  });
});
