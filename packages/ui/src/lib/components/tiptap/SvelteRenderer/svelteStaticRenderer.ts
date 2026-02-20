import type { Extensions, JSONContent, Mark, Node } from "@tiptap/core";
import {
  renderToElement,
  TiptapStaticRenderer,
  type TiptapStaticRendererOptions,
} from "@tiptap/static-renderer";
import { ComponentRenderer, Document, SnippetRenderer } from "./nodes/index";
import type { MarkType, NodeType } from "@tiptap/core";
import { createRender, type ComponentRenderConfig } from "@humanspeak/svelte-render";
import { createRawSnippet, mount, unmount } from "svelte";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import InteractiveImage from "./nodes/InteractiveImage.svelte";
import { InteractiveCodeBlock } from "./nodes";
export function mapAttrsToHTMLAttributes(
  attrs?: Record<string, any>,
  key?: string,
): Record<string, any> {
  if (!attrs) {
    return {};
  }

  return Object.entries(attrs).reduce(
    (acc, [name, value]) => {
      // this isn't fucking react
      //   if (name === "class") {
      //     return Object.assign(acc, { className: value });
      //   }

      // React expects styles to be a object
      // so we need to convert it from string to object
      if (name === "style" && typeof value === "string") {
        const styleObject: Record<string, string> = {};
        value.split(";").forEach((style) => {
          const [styleKey, val] = style.split(":");
          if (styleKey && val) {
            // we need to turn the key into camelCase
            const camelCaseKey = styleKey.trim().replace(/-([a-z])/g, (g) => g[1].toUpperCase());
            styleObject[camelCaseKey] = val.trim();
          }
        });

        return Object.assign(acc, { style: styleObject });
      }

      return Object.assign(acc, { [name]: value });
    },
    { key },
  );
}

export function renderJSONContentToSvelteComponent<
  /**
   * A mark type is either a JSON representation of a mark or a Prosemirror mark instance
   */
  TMarkType extends { type: any } = MarkType,
  /**
   * A node type is either a JSON representation of a node or a Prosemirror node instance
   */
  TNodeType extends {
    content?: { forEach: (cb: (node: TNodeType) => void) => void };
    marks?: readonly TMarkType[];
    type: string | { name: string };
  } = NodeType,
>(options: TiptapStaticRendererOptions<ComponentRenderConfig, TMarkType, TNodeType>) {
  return TiptapStaticRenderer<ComponentRenderConfig, TMarkType, TNodeType>(
    ({ component, props }) => {
      return component(props);
    },
    options,
  );
}

const sanitizeRenderConfigs = (
  configs: ComponentRenderConfig | ComponentRenderConfig[] | undefined,
) => {
  if (!configs) {
    return [];
  }
  if (Array.isArray(configs)) {
    return configs.filter(Boolean);
  }
  return [configs].filter(Boolean);
};

const createSimpleComponent = (content: string) =>
  createRender(SnippetRenderer, {
    text: content,
  });
/**
 * Converts a style object (e.g., { color: "red", fontSize: "12px" }) back to a CSS string
 * (e.g., "color: red; font-size: 12px")
 */
const styleObjectToString = (styleObj: Record<string, string>) => {
  return Object.entries(styleObj)
    .filter(([, value]) => value != null && value !== "") // Filter out null/undefined/empty values
    .map(([key, value]) => {
      // Convert camelCase back to kebab-case for CSS properties
      // This reverses the conversion done in mapAttrsToHTMLAttributes
      // which converts "font-size" -> "fontSize" using /-([a-z])/g
      const cssKey = key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
      return `${cssKey}: ${value}`;
    })
    .join("; ");
};

/**
 * Serializes an attribute value for HTML output.
 * Handles style objects by converting them to CSS strings.
 */
const serializeAttributeValue = (key: string, value: any) => {
  // If it's a style attribute and it's an object, convert it to a CSS string
  if (key === "style" && typeof value === "object" && value !== null) {
    return styleObjectToString(value);
  }
  // For other values, convert to string and escape quotes
  const stringValue = String(value);
  // Escape quotes to prevent breaking HTML attribute syntax
  return stringValue.replace(/"/g, "&quot;");
};

const domOutputSpecToComponent =
  (content: DOMOutputSpec) =>
  (
    children?: ComponentRenderConfig | ComponentRenderConfig[] | undefined,
  ): ComponentRenderConfig => {
    const childrenArray = sanitizeRenderConfigs(children).map((child) => {
      if (typeof child === "string") {
        return createSimpleComponent(child);
      }
      return child;
    });

    if (typeof content === "string") {
      return createRender(SnippetRenderer, {
        snippet: createRawSnippet(() => ({ render: () => content })),
      }).slot(...childrenArray);
    }

    let [tag, attrs] = content as DOMOutputSpecArray;

    const htmlAttrs = typeof attrs === "object" ? mapAttrsToHTMLAttributes(attrs ?? {}) : {};
    if (htmlAttrs.key === undefined) {
      delete htmlAttrs.key;
    }
    const htmlAttrsString = Object.entries(htmlAttrs)
      .map(([key, value]) => `${key}="${serializeAttributeValue(key, value)}"`)
      .join(" ");
    const snippet = createRawSnippet(() => ({
      render: () => `<${tag} ${htmlAttrsString}></${tag}>`,
      setup: (target) => {
        const mountedChildren: {}[] = [];
        for (const child of childrenArray) {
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

export const renderToSvelteComponent = ({
  content,
  extensions,
  options,
}: {
  content: Node | JSONContent;
  extensions: Extensions;
  options?: Partial<TiptapStaticRendererOptions<ComponentRenderConfig, Mark, Node>>;
}) => {
  return renderToElement<ComponentRenderConfig>({
    renderer: renderJSONContentToSvelteComponent,
    domOutputSpecToElement: domOutputSpecToComponent,
    mapDefinedTypes: {
      // Map a doc node to concatenated children
      doc: (context) => {
        const children = sanitizeRenderConfigs(context.children);
        return createRender(Document).slot(...children);
      },
      text: ({ node }) => {
        return createSimpleComponent(node.text ?? "");
      },
      image: ({ node }) => {
        return createRender(InteractiveImage, { ...node.attrs });
      },
      codeBlock: ({ node }: { node: any }) => {
        return createRender(InteractiveCodeBlock, {
          language: node.attrs?.language || null,
          content: node.content.content[0]?.text ?? "",
        });
      },
    },
    content,
    extensions,
    options,
  });
};
