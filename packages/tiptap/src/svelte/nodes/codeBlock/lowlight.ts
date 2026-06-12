import { common, createLowlight } from "lowlight";

/** Shared lowlight instance with the useful/common highlight.js grammars registered. */
export const lowlight = createLowlight(common);

/** Whether a language id (or hljs alias) resolves to a registered grammar. */
export const isLanguageRegistered = (language: string): boolean =>
  lowlight.listLanguages().includes(language) || Boolean(lowlight.registered?.(language));
