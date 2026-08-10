import { createContext } from "svelte";
import { MediaQuery } from "svelte/reactivity";

export const PHONE_BREAKPOINT = 768;
export const TABLET_BREAKPOINT = 1024;

export class IsMobile extends MediaQuery {
  constructor() {
    super(`max-width: ${PHONE_BREAKPOINT - 1}px`);
  }
}

export class IsPhone extends IsMobile {}

const [useIsPhone, setIsPhoneStoreContext] = createContext<IsPhone>();

export const setIsPhoneContext = () => setIsPhoneStoreContext(new IsPhone());

export { useIsPhone };

export class IsTabletOrBelow extends MediaQuery {
  constructor() {
    super(`max-width: ${TABLET_BREAKPOINT - 1}px`);
  }
}
