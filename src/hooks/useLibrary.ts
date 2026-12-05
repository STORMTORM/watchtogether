import { queryKeys } from "@/hooks/queryKeys";
import {
  addLibraryItem,
  getLibraryItems,
  removeLibraryItem,
} from "@/services/libraryService";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export function useLibrary() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: queryKeys.libraryItems,
    queryFn: getLibraryItems,
  });

  const addMutation = useMutation({
    mutationFn: addLibraryItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryItems });
    },
  });

  const removeMutation = useMutation({
    mutationFn: removeLibraryItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.libraryItems });
    },
  });

  return {
    items: query.data ?? [],
    isLoading: query.isLoading,
    addItem: addMutation.mutateAsync,
    removeItem: removeMutation.mutateAsync,
  };
}
