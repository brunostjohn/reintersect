import { createContext, useContext } from "react";

export const InertContext = createContext(false);

export const useInert = () => useContext(InertContext);
