/**
 * SvelteKit adapter for Facehash image generation.
 *
 * @example
 * ```ts
 * // src/routes/api/avatar/+server.ts
 * import { toFacehashHandler } from 'facehash-sv/sveltekit';
 *
 * export const GET = toFacehashHandler();
 * ```
 *
 * @packageDocumentation
 */

export type { FacehashData, FaceType, Variant } from "../core/index.ts";
export { type FacehashHandlerOptions, toFacehashHandler } from "./handler.ts";
