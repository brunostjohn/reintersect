import type { AnyAgentMdxTagMeta } from "./types";
import { AGENT_MDX_CATALOG } from "./catalog";

const CATALOG: readonly AnyAgentMdxTagMeta[] = AGENT_MDX_CATALOG;
const TAG_REFERENCE = /<([A-Z][A-Za-z0-9]*)/g;

const metaByName = new Map(CATALOG.map((meta) => [meta.name.toLowerCase(), meta]));

export const referencedTagNames = (meta: AnyAgentMdxTagMeta): ReadonlyArray<string> =>
  Array.from(
    new Set(
      Array.from(meta.example.matchAll(TAG_REFERENCE), ([, name]) => name ?? "").filter(
        (name) => name !== meta.name && metaByName.has(name.toLowerCase()),
      ),
    ),
  );

export const TOP_LEVEL_TAG_NAMES: ReadonlyArray<string> = CATALOG.filter(
  ({ parent }) => parent === undefined,
).map(({ name }) => name);

export interface ComponentAttribute {
  readonly name: string;
  readonly description: string;
}

export interface ComponentSummary {
  readonly name: string;
  readonly placement: AnyAgentMdxTagMeta["placement"];
  readonly selfClosing: boolean;
  readonly parent?: string;
  readonly description: string;
  readonly example: string;
  readonly whenToUse: string;
  readonly attributes: ReadonlyArray<ComponentAttribute>;
}

export interface ComponentDetail extends ComponentSummary {
  readonly children: ReadonlyArray<ComponentSummary>;
}

export interface ComponentDetails {
  readonly components: ReadonlyArray<ComponentDetail>;
  readonly compositionNotes?: string;
  readonly unknown: ReadonlyArray<string>;
  readonly available: ReadonlyArray<string>;
}

export const COMPOSITION_NOTES = `Container tags accept markdown children, so anything from the markdown surface nests inside them, including other tags. Patterns that work well: a Callout holding a task list tracks a short checklist with emphasis; a Card holding a table scopes the comparison it contains; Steps holding fenced code walk through commands one stage at a time. A media answer stays anchored in prose, for example one sentence of context followed by a Gallery of Image tags. A guided close pairs Steps with a Callout variant="warning" and a Suggestions block offering the next thing to do. Introduce each component with a sentence of context and keep the reply mostly prose.`;

const summarize = (meta: AnyAgentMdxTagMeta): ComponentSummary => ({
  name: meta.name,
  placement: meta.placement,
  selfClosing: meta.selfClosing,
  ...(meta.parent === undefined ? {} : { parent: meta.parent }),
  description: meta.description,
  example: meta.example,
  whenToUse: meta.whenToUse,
  attributes: Object.entries(meta.propDescriptions).map(([name, description]) => ({
    name,
    description,
  })),
});

const familyOf = (meta: AnyAgentMdxTagMeta) =>
  meta.parent === undefined ? meta : (metaByName.get(meta.parent.toLowerCase()) ?? meta);

const detail = (meta: AnyAgentMdxTagMeta): ComponentDetail => ({
  ...summarize(meta),
  children: referencedTagNames(meta).flatMap((name) => {
    const child = metaByName.get(name.toLowerCase());

    return child === undefined ? [] : [summarize(child)];
  }),
});

export const describeComponents = (names: ReadonlyArray<string>): ComponentDetails => {
  const requested = names.map((name) => ({
    name,
    meta: metaByName.get(name.trim().toLowerCase()),
  }));
  const unknown = requested.flatMap(({ name, meta }) => (meta === undefined ? [name] : []));
  const families = requested.flatMap(({ meta }) => (meta === undefined ? [] : [familyOf(meta)]));
  const components = Array.from(new Map(families.map((meta) => [meta.name, meta])).values()).map(
    detail,
  );
  const includesContainer = components.some(({ selfClosing }) => !selfClosing);

  return {
    components,
    ...(includesContainer ? { compositionNotes: COMPOSITION_NOTES } : {}),
    unknown,
    available: TOP_LEVEL_TAG_NAMES,
  };
};
