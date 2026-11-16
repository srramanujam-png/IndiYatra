import { createContext, useContext } from "react";

// Top-level navigation shared by every page header: where the main tabs go,
// plus the settings/role values the header needs. Provided once in App.jsx so
// pages no longer pass a dozen navigation props through to PageHeader.
export const NavContext = createContext(null);
export const useNavContext = () => useContext(NavContext);
