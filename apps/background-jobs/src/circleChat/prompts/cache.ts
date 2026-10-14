import { Array, Predicate } from "effect";

export const STRUCTURING_PROMPT_CACHE_TTL = "30m";

export interface PromptParts {
  readonly prefix: string;
  readonly suffix: string;
}

export interface CachedPrompt extends PromptParts {
  readonly cacheKey: string;
}

export type StructuringPrompt = string | CachedPrompt;

export const joinPromptParts = ({ prefix, suffix }: PromptParts) => `${prefix}${suffix}`;

export interface InstructedPromptOptions {
  readonly instructions: ReadonlyArray<string>;
  readonly body: ReadonlyArray<string>;
}

export const instructedPromptParts = ({ instructions, body }: InstructedPromptOptions) => ({
  prefix: Array.join(instructions, "\n"),
  suffix: `\n${Array.join(["", ...body], "\n")}`,
});

export interface StructuringCacheKeyOptions {
  readonly task: string;
  readonly scopeId: string;
  readonly variant?: string;
}

export const structuringCacheKey = ({ task, scopeId, variant }: StructuringCacheKeyOptions) =>
  variant === undefined
    ? `circle-chat:${task}:${scopeId}`
    : `circle-chat:${task}-${variant}:${scopeId}`;

export const promptText = (prompt: StructuringPrompt) =>
  Predicate.isString(prompt) ? prompt : joinPromptParts(prompt);

export const appendToPrompt = (prompt: StructuringPrompt, text: string) =>
  Predicate.isString(prompt)
    ? `${prompt}${text}`
    : { ...prompt, suffix: `${prompt.suffix}${text}` };

export const generationPrompt = (prompt: StructuringPrompt) =>
  Predicate.isString(prompt)
    ? prompt
    : {
        prefix: prompt.prefix,
        suffix: prompt.suffix,
        cache: { key: prompt.cacheKey, ttl: STRUCTURING_PROMPT_CACHE_TTL } as const,
      };
