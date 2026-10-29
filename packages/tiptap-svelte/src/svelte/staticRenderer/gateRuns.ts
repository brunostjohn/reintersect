import type { Mark, Node } from "@tiptap/pm/model";
import type { NodeProps, TiptapStaticRendererOptions } from "@tiptap/static-renderer";
import type { SvelteRenderConfig } from "./renderSegments";
import { STORY_GATE_MARK } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Record } from "effect";

type StaticRendererOptions = TiptapStaticRendererOptions<SvelteRenderConfig, Mark, Node>;

type StaticNodeProps = NodeProps<Node, SvelteRenderConfig | SvelteRenderConfig[]>;

const gateOf = (node: Node) =>
  Array.findFirst(node.marks, (mark) => mark.type.name === STORY_GATE_MARK);

const isGated = (node: Node) => Option.isSome(gateOf(node));

const sameGate = (self: Node, that: Node) =>
  Option.getEquivalence((a: Mark, b: Mark) => a.eq(b))(gateOf(self), gateOf(that));

export const withGateRuns = (options: StaticRendererOptions): StaticRendererOptions => {
  const renderGate = options.markMapping[STORY_GATE_MARK];

  const runChildren = ({ node, renderElement }: StaticNodeProps) => {
    const render = (child: Node) => Array.ensure(renderElement({ content: child, parent: node }));
    const children = node.content.content;

    if (!Array.isNonEmptyReadonlyArray(children)) return [];

    return Array.flatMap(Array.groupWith(children, sameGate), (run) =>
      Option.match(gateOf(Array.headNonEmpty(run)), {
        onNone: () => Array.flatMap(run, render),
        onSome: (gate) => [
          renderGate({
            mark: gate,
            node: Array.headNonEmpty(run),
            parent: node,
            children: Array.flatMap(run, (child) =>
              render(child.mark(gate.removeFromSet(child.marks))),
            ),
          }),
        ],
      }),
    );
  };

  return {
    ...options,
    nodeMapping: Record.map(
      options.nodeMapping,
      (renderNode) => (props: StaticNodeProps) =>
        props.node.inlineContent && Array.some(props.node.content.content, isGated)
          ? renderNode({
              node: props.node,
              parent: props.parent,
              renderElement: props.renderElement,
              get children() {
                return runChildren(props);
              },
            })
          : renderNode(props),
    ),
  };
};
