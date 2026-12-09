"use client";

import React, { createContext, useContext } from "react";

const ClerkAvailabilityContext = createContext<boolean>(false);

export function ClerkAvailabilityProvider({
  available,
  children,
}: {
  available: boolean;
  children: React.ReactNode;
}) {
  return (
    <ClerkAvailabilityContext.Provider value={available}>
      {children}
    </ClerkAvailabilityContext.Provider>
  );
}

export function useIsClerkAvailable(): boolean {
  return useContext(ClerkAvailabilityContext);
}
