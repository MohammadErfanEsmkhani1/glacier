import { usePersonalLists, refreshPersonalLists, togglePersonalFavorite } from './personalLists'

export function useFavorites() {
  const personalLists = usePersonalLists()

  return {
    userId: personalLists.userId,
    favoriteIds: personalLists.favoriteIds,
    recentIds: personalLists.recentIds,
    recentTitles: personalLists.recentTitles,
    loading: personalLists.loadingFavorites,
    recentLoading: personalLists.loadingRecent,
    refreshing: personalLists.refreshing,
    error: personalLists.error,
    toggleFavorite: togglePersonalFavorite,
    refresh: refreshPersonalLists,
  }
}
