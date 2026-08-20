import type {
  ComposioGetToolSchemasData,
  ComposioManagedConnection,
  ComposioMetaToolPart,
  ComposioMetaToolSlug,
  ComposioMultiExecuteToolResult,
  ComposioSearchToolsQuery,
  ComposioSearchToolsResult,
  ComposioWaitConnection,
} from "./index";
import { describe, expectTypeOf, it } from "vitest";

type ExpectedMetaToolSlug =
  | "COMPOSIO_SEARCH_TOOLS"
  | "COMPOSIO_GET_TOOL_SCHEMAS"
  | "COMPOSIO_MANAGE_CONNECTIONS"
  | "COMPOSIO_WAIT_FOR_CONNECTIONS"
  | "COMPOSIO_MULTI_EXECUTE_TOOL"
  | "COMPOSIO_REMOTE_BASH_TOOL"
  | "COMPOSIO_REMOTE_WORKBENCH";

const assertMetaToolNarrowing = (part: ComposioMetaToolPart) => {
  if (part.state !== "output-available") return;

  switch (part.type) {
    case "tool-COMPOSIO_SEARCH_TOOLS":
      expectTypeOf(part.input.queries).toEqualTypeOf<ComposioSearchToolsQuery[]>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<ComposioSearchToolsResult[]>();
      break;
    case "tool-COMPOSIO_GET_TOOL_SCHEMAS":
      expectTypeOf(part.input.tool_slugs).toEqualTypeOf<string[]>();
      expectTypeOf(part.output.data).toEqualTypeOf<ComposioGetToolSchemasData>();
      break;
    case "tool-COMPOSIO_MANAGE_CONNECTIONS":
      expectTypeOf(part.input.toolkits).toEqualTypeOf<string[]>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<
        Record<string, ComposioManagedConnection>
      >();
      break;
    case "tool-COMPOSIO_WAIT_FOR_CONNECTIONS":
      expectTypeOf(part.input.mode).toEqualTypeOf<"any" | "all" | undefined>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<
        Record<string, ComposioWaitConnection>
      >();
      break;
    case "tool-COMPOSIO_MULTI_EXECUTE_TOOL":
      expectTypeOf(part.input.sync_response_to_workbench).toEqualTypeOf<boolean>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<ComposioMultiExecuteToolResult[]>();
      break;
    case "tool-COMPOSIO_REMOTE_BASH_TOOL":
      expectTypeOf(part.input.command).toEqualTypeOf<string>();
      expectTypeOf(part.output.data.stdout).toEqualTypeOf<string>();
      break;
    case "tool-COMPOSIO_REMOTE_WORKBENCH":
      expectTypeOf(part.input.code_to_execute).toEqualTypeOf<string>();
      expectTypeOf(part.output.data.results).toEqualTypeOf<string>();
      break;
    default: {
      const exhaustive: never = part;
      return exhaustive;
    }
  }
};

describe("Composio AI exports", () => {
  it("keeps all canonical meta-tool names and their parts statically narrow", () => {
    expectTypeOf<ComposioMetaToolSlug>().toEqualTypeOf<ExpectedMetaToolSlug>();
    expectTypeOf(assertMetaToolNarrowing).toBeFunction();
  });
});
