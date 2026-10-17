import type { Context, ReactNode } from "react";
import type { HomeCatchUpState } from "@/components/home/catchUp/useHomeCatchUp";
import type { SidebarCircleContext } from "@/components/home/HomeSidebarCircleRow";
import type { SidebarPersonContext } from "@/components/home/HomeSidebarPersonRow";
import type { HomeSectionKey } from "@/components/home/types";
import type { HomeBodyState } from "@/components/home/useHomeBody";
import type { HomeFavouriteRows, HomeFavouritesState } from "@/components/home/useHomeFavourites";
import type { HomeJobBuilder, HomePrefetchRef } from "@/components/home/useHomePrefetch";
import type { HomeUpcoming } from "@/components/home/useHomeUpcoming";
import type { SetupChecklist } from "@/components/home/useSetupChecklist";
import { createContext, useCallback, useContext } from "react";
import { usePrefetchIntent } from "@/lib/prefetch/usePrefetch";

export interface HomeSections {
  readonly isAdminOrOwner: boolean;
  readonly onToggleSection: (section: HomeSectionKey) => void;
  readonly favouritesEditable: boolean;
  readonly favouritesEditing: boolean;
  readonly onToggleFavouritesEditing: () => void;
  readonly circlesHiddenNews: boolean;
  readonly externalHiddenNews: boolean;
  readonly peopleHiddenNews: boolean;
  readonly activeCirclesHidden: boolean;
  readonly onToggleActiveCircles: () => void;
}

export interface HomeRetries {
  readonly favourites: () => void;
  readonly circles: () => void;
  readonly people: () => void;
}

export interface HomeUpcomingRows {
  readonly nowMs: number;
  readonly myMemberId: string;
  readonly onToggleExpanded: () => void;
}

const HomeSectionsContext = createContext<HomeSections | null>(null);
const HomeRetriesContext = createContext<HomeRetries | null>(null);
const HomeCircleRowsContext = createContext<SidebarCircleContext | null>(null);
const HomePersonRowsContext = createContext<SidebarPersonContext | null>(null);
const HomeFavouriteRowsContext = createContext<HomeFavouriteRows | null>(null);
const HomeUpcomingRowsContext = createContext<HomeUpcomingRows | null>(null);
const HomeChecklistContext = createContext<SetupChecklist | null>(null);
const HomeCatchUpContext = createContext<HomeCatchUpState | null>(null);
const HomePrefetchRefContext = createContext<HomePrefetchRef | null>(null);

const useHomeSlice = <T,>(context: Context<T | null>) => {
  const value = useContext(context);
  if (value === null) throw new Error("Home list rows must render inside HomeListProvider");

  return value;
};

export const useHomeSections = () => useHomeSlice(HomeSectionsContext);
export const useHomeRetries = () => useHomeSlice(HomeRetriesContext);
export const useHomeCircleRows = () => useHomeSlice(HomeCircleRowsContext);
export const useHomePersonRows = () => useHomeSlice(HomePersonRowsContext);
export const useHomeFavouriteRows = () => useHomeSlice(HomeFavouriteRowsContext);
export const useHomeUpcomingRows = () => useHomeSlice(HomeUpcomingRowsContext);
export const useHomeChecklist = () => useHomeSlice(HomeChecklistContext);
export const useHomeCatchUpState = () => useHomeSlice(HomeCatchUpContext);
export const useHomePrefetchContext = () => useHomeSlice(HomePrefetchRefContext);

export const useHomeIntent = () => {
  const intent = usePrefetchIntent();
  const context = useHomePrefetchContext();

  return useCallback(
    (build: HomeJobBuilder) => {
      const job = build({ context: context.current, priority: "intent" });
      if (job !== null) intent(job);
    },
    [intent, context],
  );
};

export interface HomeListProviderProps {
  readonly isAdminOrOwner: boolean;
  readonly body: HomeBodyState;
  readonly favourites: HomeFavouritesState;
  readonly upcoming: HomeUpcoming;
  readonly checklist: SetupChecklist;
  readonly catchUp: HomeCatchUpState;
  readonly prefetch: HomePrefetchRef;
  readonly onToggleSection: (section: HomeSectionKey) => void;
  readonly children: ReactNode;
}

export const HomeListProvider = ({
  isAdminOrOwner,
  body,
  favourites,
  upcoming,
  checklist,
  catchUp,
  prefetch,
  onToggleSection,
  children,
}: HomeListProviderProps) => {
  const { circles, people } = body;
  const sections: HomeSections = {
    isAdminOrOwner,
    onToggleSection,
    favouritesEditable: favourites.reorderable,
    favouritesEditing: favourites.editing,
    onToggleFavouritesEditing: favourites.toggleEditing,
    circlesHiddenNews: circles.hiddenNews,
    externalHiddenNews: circles.external.hiddenNews,
    peopleHiddenNews: people.hiddenNews,
    activeCirclesHidden: circles.activeHidden,
    onToggleActiveCircles: circles.toggleActive,
  };
  const retries: HomeRetries = {
    favourites: favourites.retry,
    circles: circles.retry,
    people: people.retry,
  };
  const upcomingRows: HomeUpcomingRows = {
    nowMs: upcoming.nowMs,
    myMemberId: upcoming.myMemberId,
    onToggleExpanded: upcoming.toggleExpanded,
  };

  return (
    <HomeSectionsContext.Provider value={sections}>
      <HomeRetriesContext.Provider value={retries}>
        <HomeCircleRowsContext.Provider value={body.circleContext}>
          <HomePersonRowsContext.Provider value={body.personContext}>
            <HomeFavouriteRowsContext.Provider value={favourites.rows}>
              <HomeUpcomingRowsContext.Provider value={upcomingRows}>
                <HomeChecklistContext.Provider value={checklist}>
                  <HomeCatchUpContext.Provider value={catchUp}>
                    <HomePrefetchRefContext.Provider value={prefetch}>
                      {children}
                    </HomePrefetchRefContext.Provider>
                  </HomeCatchUpContext.Provider>
                </HomeChecklistContext.Provider>
              </HomeUpcomingRowsContext.Provider>
            </HomeFavouriteRowsContext.Provider>
          </HomePersonRowsContext.Provider>
        </HomeCircleRowsContext.Provider>
      </HomeRetriesContext.Provider>
    </HomeSectionsContext.Provider>
  );
};
