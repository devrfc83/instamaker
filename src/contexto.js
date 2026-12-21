import { createContext, useContext } from "react";

export const ContextoApp = createContext(null);
export const useApp = () => useContext(ContextoApp);
