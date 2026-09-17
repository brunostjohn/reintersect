import { Schema } from "effect";

export const BRANCH_MAX_CHARS = 256;

export const CodingAgentHost = Schema.Literal("claudeCode", "cursor", "codex", "opencode", "other");
