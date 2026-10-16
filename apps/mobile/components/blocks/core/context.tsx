import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { IntegrationBlockAudienceSlot } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type {
  BlockFormHost,
  BlockFrameHost,
  BlockSections,
  BlockSession,
  BlockStore,
  ControlGroup,
} from "./types";
import { AudienceSlots, headingLevels } from "@reintersect/tiptap/isomorphic/blockUiView";
import { createContext, useContext, useId, useMemo, useState, useSyncExternalStore } from "react";
import { BlockLiveContext } from "./live";
import { STATIC_SESSION } from "./session";
import { IntegrationBlockStore } from "./store";
import { BlockWidthContext } from "./width";

const NO_FRAME: BlockFrameHost = { bare: false, fromDevInstall: false };

const NO_SECTIONS: BlockSections = {
  has: () => false,
  isOpen: () => undefined,
  setOpen: () => undefined,
  toggle: () => undefined,
};

const SessionContext = createContext<BlockSession>(STATIC_SESSION);

const StoreContext = createContext(new IntegrationBlockStore("standalone"));

const FrameContext = createContext(NO_FRAME);

const SectionsContext = createContext(NO_SECTIONS);

export const AudienceSlotsContext = createContext(new AudienceSlots(() => []));

export const TabsKeysContext = createContext<ReadonlyMap<BlockUiNode, string> | undefined>(
  undefined,
);

export const BlockFormContext = createContext<BlockFormHost | undefined>(undefined);

export const ControlGroupContext = createContext<ControlGroup | undefined>(undefined);

export const HeadingLevelsContext = createContext(headingLevels());

export interface BlockScopeProps {
  readonly session: BlockSession;
  readonly store: IntegrationBlockStore;
  readonly frame: BlockFrameHost;
  readonly audienceSlots: ReadonlyArray<IntegrationBlockAudienceSlot>;
  readonly width?: number;
  readonly live?: boolean;
  readonly children: ReactNode;
}

export const BlockScope = ({
  session,
  store,
  frame,
  audienceSlots,
  width,
  live,
  children,
}: BlockScopeProps) => {
  const slots = useMemo(() => new AudienceSlots(() => audienceSlots), [audienceSlots]);
  const outerWidth = useContext(BlockWidthContext);
  const outerLive = useContext(BlockLiveContext);

  return (
    <SessionContext value={session}>
      <StoreContext value={store}>
        <FrameContext value={frame}>
          <AudienceSlotsContext value={slots}>
            <BlockWidthContext value={width ?? outerWidth}>
              <BlockLiveContext value={live ?? outerLive}>{children}</BlockLiveContext>
            </BlockWidthContext>
          </AudienceSlotsContext>
        </FrameContext>
      </StoreContext>
    </SessionContext>
  );
};

export interface BlockSectionsScopeProps {
  readonly defaults: ReadonlyMap<string, boolean>;
  readonly children: ReactNode;
}

export const BlockSectionsScope = ({ defaults, children }: BlockSectionsScopeProps) => {
  const [open, setOpen] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  const sections = useMemo(
    (): BlockSections => ({
      has: (handle) => open.has(handle) || defaults.has(handle),
      isOpen: (handle) => open.get(handle) ?? defaults.get(handle),
      setOpen: (handle, value) => setOpen((current) => new Map(current).set(handle, value)),
      toggle: (handle) =>
        setOpen((current) =>
          new Map(current).set(handle, (current.get(handle) ?? defaults.get(handle)) !== true),
        ),
    }),
    [open, defaults],
  );

  return <SectionsContext value={sections}>{children}</SectionsContext>;
};

export const useBlockSession = () => useContext(SessionContext);

export const useBlockStore = (): BlockStore => {
  const store = useContext(StoreContext);

  return useSyncExternalStore(store.subscribe, store.snapshot);
};

export const useBlockFrame = () => useContext(FrameContext);

export const useBlockSections = () => useContext(SectionsContext);

export const useAudienceSlots = () => useContext(AudienceSlotsContext);

export const useTabsKey = (node: BlockUiNode) => {
  const keys = useContext(TabsKeysContext);
  const id = useId();

  return keys?.get(node) ?? `tabs:${id}`;
};

export const useBlockForm = () => useContext(BlockFormContext);

export const useControlGroup = () => useContext(ControlGroupContext);

export const useHeadingLevels = () => useContext(HeadingLevelsContext);
