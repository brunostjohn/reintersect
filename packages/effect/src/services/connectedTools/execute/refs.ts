import type { ConnectedToolRef } from "#services/connectedTools/types";

export const isWriteItem = (ref: ConnectedToolRef) => !ref.readOnly;
