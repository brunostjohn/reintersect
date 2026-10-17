import type { ReactNode } from "react";
import type { BlockRowHost, HostedBlock, HostedMirror, HostedRow } from "./types";
import { INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { Array, Option, Schema } from "effect";
import { createContext, useContext, useMemo } from "react";
import { useWindowDimensions } from "react-native";
import { useBlockWidth } from "@/components/blocks/core/width";
import { useRowLive } from "./rowLiveness";

export const BLOCK_ROW_TYPE = "block";

export const BlockRowHostContext = createContext<BlockRowHost | undefined>(undefined);

const isTopLevelContent = Schema.is(
  Schema.Struct({ content: Schema.Array(Schema.Struct({ type: Schema.String })) }),
);

export const holdsIntegrationBlock = (content: unknown) =>
  isTopLevelContent(content) &&
  Array.some(content.content, (node) => node.type === INTEGRATION_BLOCK);

const hostedById = <Row extends { readonly id: string }>(
  rows: ReadonlyArray<Row> | undefined,
  id: string,
) => Option.getOrUndefined(Array.findFirst(rows ?? [], (row) => row.id === id));

export interface BlockRowProps {
  readonly rowKey?: string;
  readonly inset: number;
  readonly blocks?: ReadonlyArray<HostedBlock>;
  readonly mirrors?: ReadonlyArray<HostedMirror>;
  readonly children: ReactNode;
}

export const BlockRow = ({ rowKey, inset, blocks, mirrors, children }: BlockRowProps) => {
  const { width } = useWindowDimensions();
  const host = useMemo(
    (): BlockRowHost => ({ rowKey, width: Math.max(0, width - inset), blocks, mirrors }),
    [rowKey, width, inset, blocks, mirrors],
  );

  return <BlockRowHostContext value={host}>{children}</BlockRowHostContext>;
};

export const useBlockRowHost = (blockId: string, interactive: boolean) => {
  const host = useContext(BlockRowHostContext);
  const visibility = useRowLive(host?.rowKey);
  const live = interactive && visibility.live;
  const seedWidth = useBlockWidth();
  const hosted = useMemo(
    (): HostedRow => ({
      block: hostedById(host?.blocks, blockId),
      mirror: hostedById(host?.mirrors, blockId),
    }),
    [host?.blocks, host?.mirrors, blockId],
  );

  return {
    live,
    wake: interactive && !live ? visibility.wake : undefined,
    width: host?.width ?? seedWidth,
    hosted,
  };
};
