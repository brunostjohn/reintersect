import { getContext, setContext } from "svelte";

export type SourceSchema = {
  href: string;
  domain: string;
};

export class SourceClass {
  href = $state("");
  domain = $state("");

  constructor(props: { href: string }) {
    this.setHref(props.href);
  }

  setHref(href: string) {
    this.href = href;
    try {
      this.domain = new URL(href).hostname;
    } catch {
      this.domain = href.split("/").pop() || href;
    }
  }
}

const SOURCE_KEY = Symbol("source");

export function setSourceContext(contextInstance: SourceClass) {
  setContext(SOURCE_KEY, contextInstance);
}

export function getSourceContext(): SourceClass {
  const context = getContext<SourceClass>(SOURCE_KEY);

  if (!context) {
    throw new Error("Source.* must be used inside <Source>");
  }

  return context;
}
