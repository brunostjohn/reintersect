import { Option } from "effect";

const MCP_CONNECT_STATUS_PARAM = "mcpConnect";

export const MCP_CONNECT_RETURN_URL = "com.reintersect.mobile:///";

export const mcpConnectFailed = (returnedUrl: string) =>
  Option.exists(
    Option.liftThrowable(() => new URL(returnedUrl))(),
    (url) => url.searchParams.get(MCP_CONNECT_STATUS_PARAM) === "failed",
  );
