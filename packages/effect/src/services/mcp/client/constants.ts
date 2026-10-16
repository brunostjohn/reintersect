import { Duration } from "effect";

export const MCP_CLIENT_NAME = "Reintersect";

export const MCP_CLIENT_VERSION = "1.0.0";

export const MCP_TOOL_KEY_PREFIX = "mcp_";

export const MCP_TOOL_KEY_SEPARATOR = "__";

export const MCP_TOOL_KEY_MAX_LENGTH = 64;

export const MCP_TOOL_KEY_HASH_LENGTH = 8;

export const MCP_CONNECT_TIMEOUT = Duration.seconds(30);

export const MCP_VERSION_PROBE_TIMEOUT = Duration.seconds(8);

export const MCP_LIST_TOOLS_TIMEOUT = Duration.seconds(30);

export const MCP_CALL_TOOL_TIMEOUT = Duration.minutes(2);

export const MCP_LIST_MAX_PAGES = 10;

export const MCP_RESPONSE_MAX_BYTES = 4 * 1024 * 1024;

export const MCP_SNAPSHOT_MAX_TOOLS = 200;

export const MCP_TOOL_TEXT_MAX_CHARS = 2000;

export const MCP_TOOL_SCHEMA_MAX_CHARS = 32 * 1024;

export const MCP_APPROVAL_SUMMARY_MAX_CHARS = 280;

export const MCP_INPUT_MESSAGE_MAX_CHARS = 500;

export const MCP_INPUT_ANSWER_MAX_CHARS = 2000;

export const MCP_INPUT_SCHEMA_MAX_CHARS = 16 * 1024;

export const MCP_INPUT_REQUESTS_MAX = 10;

export const MCP_INPUT_REQUEST_TTL = Duration.minutes(15);

export const MCP_INPUT_RECORD_RETENTION = Duration.minutes(30);

export const MCP_SNAPSHOT_DEFAULT_TTL = Duration.hours(24);

export const MCP_SNAPSHOT_MIN_TTL = Duration.hours(1);

export const MCP_HEADER_MISMATCH_CODE = -32_020;

export const MCP_TOOL_NOT_FOUND_MESSAGE = /\bunknown tool\b|\btool\b.*\bnot found\b/i;
