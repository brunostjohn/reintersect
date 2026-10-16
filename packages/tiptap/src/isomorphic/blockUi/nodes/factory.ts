import {
  BLOCK_UI_CONTENT,
  blockUiContainerSpec,
  blockUiLeafSpec,
} from "#isomorphic/blockUi/contentModel.ts";
import {
  BLOCK_UI_ROOT,
  type BlockUiContainerName,
  type BlockUiLeafName,
} from "#isomorphic/blockUi/names.ts";
import { createNodeBase } from "#lib/node.ts";
import { BLOCK_UI_LEAF_TEXT } from "./text.ts";

interface BlockUiNodeSpec<Name> {
  readonly name: Name;
  readonly attrs: ReadonlyArray<string>;
}

const attributes = (names: ReadonlyArray<string>) =>
  Object.fromEntries(names.map((name) => [name, { default: undefined, rendered: false }]));

export const blockUiContainer = ({ name, attrs }: BlockUiNodeSpec<BlockUiContainerName>) =>
  createNodeBase({
    name,
    ...blockUiContainerSpec(name),
    selectable: false,
    draggable: false,
    addAttributes: () => attributes([...attrs, "audience"]),
    parseHTML: () => [],
    renderHTML: () => ["div", { "data-type": name }, 0],
    renderText: undefined,
    renderMarkdown: undefined,
  });

export const blockUiLeaf = ({ name, attrs }: BlockUiNodeSpec<BlockUiLeafName>) => {
  const spec = blockUiLeafSpec(name);

  return createNodeBase({
    name,
    ...spec,
    selectable: false,
    draggable: false,
    addAttributes: () => attributes([...attrs, "audience"]),
    parseHTML: () => [],
    renderHTML: () => ["inline" in spec ? "span" : "div", { "data-type": name }],
    renderText: ({ node }) => BLOCK_UI_LEAF_TEXT[name](node.attrs),
    renderMarkdown: undefined,
  });
};

export const blockUiRoot = createNodeBase({
  name: BLOCK_UI_ROOT,
  topNode: true,
  content: BLOCK_UI_CONTENT[BLOCK_UI_ROOT],
  addAttributes: () => attributes(["catalog", "summary"]),
  parseHTML: () => [],
  renderHTML: () => ["div", { "data-type": BLOCK_UI_ROOT }, 0],
  renderText: undefined,
  renderMarkdown: undefined,
});
