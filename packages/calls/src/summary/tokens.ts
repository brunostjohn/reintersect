export const CHAT_TOKEN_BUDGET = 2000;

export const SINGLE_PASS_TOKEN_LIMIT = 80_000;

export const TRANSCRIPT_CHUNK_TOKEN_BUDGET = 25_000;

export const CHUNK_OVERLAP_TOKENS = 100;

export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

export const estimateLineTokens = (line: string) => estimateTokens(line) + 1;
