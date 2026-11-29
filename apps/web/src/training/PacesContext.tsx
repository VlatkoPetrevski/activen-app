import type { HrZone, TrainingPaces } from "@activen/domain";
import { createContext, useContext, type ReactNode } from "react";

/**
 * The training paces of the athlete whose plan is shown (from their goal), so a named pace in a
 * workout ("M pace", "5K темпо") is shown with its numbers. Null without a goal.
 */
const PacesContext = createContext<TrainingPaces | null>(null);

/**
 * The heart-rate zones of the same athlete (from their app or watch first, else entered or the
 * % of max HR default), so a planned step also shows its pulse. Empty when unknown.
 */
const ZonesContext = createContext<readonly HrZone[]>([]);

export function PacesProvider({
  paces,
  zones,
  children,
}: {
  paces: TrainingPaces | null | undefined;
  zones?: readonly HrZone[] | undefined;
  children: ReactNode;
}) {
  return (
    <PacesContext.Provider value={paces ?? null}>
      <ZonesContext.Provider value={zones ?? []}>{children}</ZonesContext.Provider>
    </PacesContext.Provider>
  );
}

export const usePaces = () => useContext(PacesContext);
export const useHrZones = () => useContext(ZonesContext);
