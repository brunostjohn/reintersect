import type { HostedIntegrationBlocks } from "./integrationBlockRows";
import { useRichContentInteractive } from "@reintersect/tiptap-svelte";
import { Array, Option } from "effect";
import { getContext, setContext } from "svelte";

const HOSTED_BLOCKS_KEY: unique symbol = Symbol.for(
  "@reintersect/dashboard/hosted-integration-blocks",
);

type HostedBlocksGetter = () => HostedIntegrationBlocks | undefined;

export const provideHostedIntegrationBlocks = (hosted: HostedBlocksGetter) =>
  setContext(HOSTED_BLOCKS_KEY, hosted);

const useHostedIntegrationBlocks = () =>
  getContext<HostedBlocksGetter | undefined>(HOSTED_BLOCKS_KEY);

export const useHostedBlock = (blockId: () => string) => {
  const hosted = useHostedIntegrationBlocks();

  return () =>
    Option.getOrUndefined(Array.findFirst(hosted?.()?.blocks ?? [], ({ id }) => id === blockId()));
};

export const useHostedMirror = (mirrorId: () => string) => {
  const hosted = useHostedIntegrationBlocks();

  return () =>
    Option.getOrUndefined(
      Array.findFirst(hosted?.()?.mirrors ?? [], ({ id }) => id === mirrorId()),
    );
};

export const useSubscribeWhenLive = (hosted: () => unknown) => {
  const interactive = useRichContentInteractive();

  return () => hosted() === undefined || interactive.current;
};
