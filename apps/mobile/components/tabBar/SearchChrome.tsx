import type { ReactNode, RefObject } from "react";
import type { SearchBarCommands } from "react-native-screens";
import type { SearchChannel } from "@/components/tabBar/types";
import { useFocusEffect } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

interface SearchChromeControls {
  readonly setShown: (shown: boolean) => void;
  readonly setReady: (ready: boolean) => void;
  readonly channel: RefObject<SearchChannel>;
}

interface SearchChromeState {
  readonly shown: boolean;
  readonly ready: boolean;
}

const HIDDEN: SearchChromeState = { shown: false, ready: false };

const SearchControlsContext = createContext<SearchChromeControls | null>(null);
const SearchStateContext = createContext(HIDDEN);

export const SearchChromeProvider = ({ children }: { children: ReactNode }) => {
  const [shown, setShown] = useState(false);
  const [ready, setReady] = useState(false);
  const channel = useRef<SearchChannel>({ query: "" });

  return (
    <SearchControlsContext.Provider value={{ setShown, setReady, channel }}>
      <SearchStateContext.Provider value={{ shown, ready }}>{children}</SearchStateContext.Provider>
    </SearchControlsContext.Provider>
  );
};

export const useSearchShown = () => useContext(SearchStateContext).shown;

export const useSearchFieldReady = () => useContext(SearchStateContext).ready;

export const useSearchChannel = () => useContext(SearchControlsContext)?.channel;

export const useSearchChrome = (field: RefObject<SearchBarCommands | null>) => {
  const controls = useContext(SearchControlsContext);
  const setShown = controls?.setShown;
  const setReady = controls?.setReady;
  const channel = controls?.channel;
  const [fieldReady, setFieldReady] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setShown?.(true);
      const frame = { id: 0 };
      frame.id = requestAnimationFrame(() => {
        frame.id = requestAnimationFrame(() => {
          setFieldReady(true);
          frame.id = requestAnimationFrame(() => setReady?.(true));
        });
      });

      return () => {
        cancelAnimationFrame(frame.id);
        setShown?.(false);
        setReady?.(false);
      };
    }, [setShown, setReady]),
  );

  useEffect(() => {
    if (!channel) return;
    channel.current.focus = () => field.current?.focus();

    return () => {
      channel.current.focus = undefined;
    };
  }, [channel, field]);

  return fieldReady;
};
