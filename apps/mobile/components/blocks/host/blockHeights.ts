import { BoundedMap } from "@/components/blocks/core/boundedMap";

const BLOCK_HEIGHT_MEMORY = 200;

const heights = new BoundedMap<string, number>(BLOCK_HEIGHT_MEMORY);

export interface BlockHeightKey {
  readonly blockId: string;
  readonly width: number;
}

const keyOf = ({ blockId, width }: BlockHeightKey) => `${blockId}:${Math.round(width)}`;

export const rememberedBlockHeight = (key: BlockHeightKey) => heights.get(keyOf(key));

export const rememberBlockHeight = (key: BlockHeightKey, height: number) =>
  heights.set(keyOf(key), height);
