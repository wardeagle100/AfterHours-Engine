"use client";

import { createContext, useContext } from "react";

export type ViewerGeo = {
  country: string | null;
  region: string | null;
  regulated: boolean;
};

const GeoContext = createContext<ViewerGeo>({
  country: null,
  region: null,
  regulated: false,
});

export function GeoProvider({
  geo,
  children,
}: {
  geo: ViewerGeo;
  children: React.ReactNode;
}) {
  return <GeoContext.Provider value={geo}>{children}</GeoContext.Provider>;
}

export function useViewerGeo(): ViewerGeo {
  return useContext(GeoContext);
}
