import type { DOMOutputSpec } from "@tiptap/pm/model";
import { type ComponentRenderConfig, createRender } from "@humanspeak/svelte-render";
import { createRawSnippet, mount, unmount } from "svelte";
import { ComponentRenderer, ElementRenderer, SnippetRenderer } from "./components";
import { escapeHtml, normalizeHTMLAttributes, serializeAttributes } from "./htmlSerialization";
import {
  planRenderSegments,
  type SvelteRenderConfig,
  sanitizeRenderConfigs,
} from "./renderSegments";

type DOMOutputSpecChild = DOMOutputSpec | 0;

const VOID_ELEMENTS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr",
]);

const isHTMLAttributes = (value: unknown): value is Record<string, any> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const containsContentHole = (spec: unknown): boolean =>
  spec === 0 || (Array.isArray(spec) && spec.some(containsContentHole));

const renderChildSpecs = (
  specs: DOMOutputSpecChild[],
  children: SvelteRenderConfig[],
): SvelteRenderConfig[] =>
  specs.flatMap((spec) => {
    if (spec === 0) {
      return children;
    }
    return [renderDOMOutputSpec(spec, containsContentHole(spec) ? children : [])];
  });

const createAppendOnlyMixedElement = ({
  componentChildren,
  html,
}: {
  componentChildren: ComponentRenderConfig[];
  html: string;
}) => {
  const snippet = createRawSnippet(() => ({
    render: () => html,
    setup: (target) => {
      const mountedChildren: {}[] = [];
      for (const child of componentChildren) {
        const mounted = mount(ComponentRenderer, {
          target,
          props: {
            component: child,
          },
        });
        mountedChildren.push(mounted);
      }
      return () => {
        for (const child of mountedChildren) {
          unmount(child);
        }
      };
    },
  }));

  return createRender(SnippetRenderer, {
    snippet,
  });
};

const renderDOMOutputSpec = (
  content: DOMOutputSpec,
  children: SvelteRenderConfig[],
): SvelteRenderConfig => {
  if (typeof content === "string") {
    return escapeHtml(content);
  }

  const [tag, maybeAttrs, ...rest] = content as unknown as [string, unknown, ...unknown[]];
  const hasAttrs = isHTMLAttributes(maybeAttrs);
  const childSpecs = (hasAttrs ? rest : [maybeAttrs, ...rest]).filter(
    (spec): spec is DOMOutputSpecChild => spec !== undefined,
  );
  const childrenArray = childSpecs.length > 0 ? renderChildSpecs(childSpecs, children) : children;
  const htmlAttrs = hasAttrs ? normalizeHTMLAttributes(maybeAttrs) : {};
  const htmlAttrsString = serializeAttributes(htmlAttrs);

  const {
    appendOnlyComponentChildren,
    collapsedChildren,
    fullHtml,
    hasComponent,
    requiresOrderedComponentChildren,
  } = planRenderSegments(childrenArray);
  const serializedAttrs = htmlAttrsString ? ` ${htmlAttrsString}` : "";
  if (!hasComponent) {
    if (VOID_ELEMENTS.has(tag) && !fullHtml) {
      return `<${tag}${serializedAttrs}>`;
    }

    return `<${tag}${serializedAttrs}>${fullHtml}</${tag}>`;
  }

  // Current interactive nodes are block-level siblings, so the old snippet/mount path is
  // safe and faster when all static HTML comes before the Svelte components. Future inline
  // nodes like mentions can interleave static text after a component, which needs the
  // ElementRenderer fallback below to preserve child order inside the wrapping element.
  if (!requiresOrderedComponentChildren) {
    return createAppendOnlyMixedElement({
      componentChildren: appendOnlyComponentChildren,
      html: `<${tag}${serializedAttrs}>${fullHtml}</${tag}>`,
    });
  }

  return createRender(ElementRenderer, {
    attrs: htmlAttrs,
    tag,
  }).slot(...collapsedChildren);
};

export const domOutputSpecToComponent =
  (content: DOMOutputSpec) =>
  (children?: SvelteRenderConfig | SvelteRenderConfig[] | undefined): SvelteRenderConfig =>
    renderDOMOutputSpec(content, sanitizeRenderConfigs(children));
