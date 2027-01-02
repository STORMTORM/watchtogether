import { queryKeys } from "@/hooks/queryKeys";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  fetchCatalogTitleDetails,
  fetchCatalogTitles,
} from "@/services/catalogService";
import { useQuery } from "@tanstack/react-query";

export function useCatalogTitles() {
  return useQuery({
    queryKey: queryKeys.catalogTitles,
    queryFn: fetchCatalogTitles,
    enabled: isSupabaseConfigured,
  });
}

export function useCatalogTitleDetails(titleId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.catalogTitleDetails(titleId ?? ""),
    queryFn: () => fetchCatalogTitleDetails(titleId!),
    enabled: Boolean(titleId) && isSupabaseConfigured,
  });
}
