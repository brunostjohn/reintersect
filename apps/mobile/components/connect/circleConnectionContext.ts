import type { CircleConnection } from "@/components/connect/useCircleConnection";
import { createContext, useContext } from "react";

const UNCONNECTED: CircleConnection = {
  complete: false,
  identity: undefined,
  notFound: false,
  peer: undefined,
  readOnly: false,
  writable: true,
};

export const CircleConnectionContext = createContext<CircleConnection>(UNCONNECTED);

export const useCircleConnectionState = () => useContext(CircleConnectionContext);

export const useCircleWritable = () => useContext(CircleConnectionContext).writable;
