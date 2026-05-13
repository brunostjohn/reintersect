import type {
  DOMOutputSpecArray,
  Extensions,
  JSONContent,
  Mark,
  MarkType,
  Node,
  NodeType,
} from "@tiptap/core";
import type { DOMOutputSpec } from "@tiptap/pm/model";
import type { TiptapStaticRendererOptions } from "@tiptap/static-renderer";
import type { PresetType } from "@/svelte/editor/presets";
import { type ComponentRenderConfig, createRender } from "@humanspeak/svelte-render";
import { renderToElement, TiptapStaticRenderer } from "@tiptap/static-renderer";
import { createRawSnippet, mount, unmount } from "svelte";
import { InteractiveCodeBlock } from "@/svelte/nodes/codeBlock";
import { InteractiveFile } from "@/svelte/nodes/file";
import { InteractiveImage } from "@/svelte/nodes/image";
import { ComponentRenderer, Document, SnippetRenderer } from "./components";

export function mapAttrsToHTMLAttributes(
  attrs?: Record<string, any>,
  key?: string,
): Record<string, any> {
  if (!attrs) {
    return {};
  }

  return Object.entries(attrs).reduce(
    (acc, [name, value]) => {
      if (name === "style" && typeof value === "string") {
        const styleObject: Record<string, string> = {};
        value.split(";").forEach((style) => {
          const [styleKey, val] = style.split(":");
          if (styleKey && val) {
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
  TMarkType extends { type: any } = MarkType,
  TNodeType extends {
    content?: { forEach: (cb: (node: TNodeType) => void) => void };
    marks?: readonly TMarkType[];
    type: string | { name: string };
  } = NodeType,
>(options: TiptapStaticRendererOptions<ComponentRenderConfig, TMarkType, TNodeType>) {
  return TiptapStaticRenderer<ComponentRenderConfig, TMarkType, TNodeType>(
    // @ts-expect-error - this renderer accepts Svelte render configs at runtime.
    ({ component, props }) => component(props),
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

const styleObjectToString = (styleObj: Record<string, string>) =>
  Object.entries(styleObj)
    .filter(([, value]) => value != null && value !== "")
    .map(([key, value]) => {
      const cssKey = key.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
      return `${cssKey}: ${value}`;
    })
    .join("; ");

const serializeAttributeValue = (key: string, value: any) => {
  if (key === "style" && typeof value === "object" && value !== null) {
    return styleObjectToString(value);
  }
  return String(value).replace(/"/g, "&quot;");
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

    const [tag, attrs] = content as DOMOutputSpecArray;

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

interface RenderToSvelteComponentOptions {
  content: Node | JSONContent;
  extensions: Extensions;
  type: PresetType;
  options?: Partial<TiptapStaticRendererOptions<ComponentRenderConfig, Mark, Node>>;
}

interface NodeOptions {
  node: Record<string, any>;
}

export const renderToSvelteComponent = ({
  content,
  extensions,
  options,
}: RenderToSvelteComponentOptions) =>
  renderToElement<ComponentRenderConfig>({
    renderer: renderJSONContentToSvelteComponent,
    domOutputSpecToElement: domOutputSpecToComponent,
    mapDefinedTypes: {
      doc: (context) => {
        const children = sanitizeRenderConfigs(context.children);
        return createRender(Document).slot(...children);
      },
      text: ({ node }: NodeOptions) => createSimpleComponent(node.text ?? ""),
      // @ts-expect-error - attrs are passed through to the Svelte image component.
      image: ({ node }: NodeOptions) => createRender(InteractiveImage, { ...node.attrs }),
      codeBlock: ({ node }: NodeOptions) =>
        createRender(InteractiveCodeBlock, {
          language: node.attrs?.language || null,
          content: node.content.content[0]?.text ?? "",
        }),
      file: ({ node }: NodeOptions) =>
        createRender(InteractiveFile, {
          ...node.attrs,
        }),
    },
    content,
    extensions,
    // @ts-expect-error - static-renderer accepts runtime-specific renderer options.
    options,
  });
