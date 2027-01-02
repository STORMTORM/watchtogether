import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";
import type {
  CatalogEpisode,
  CatalogTitle,
  CatalogTitleDetails,
} from "@/types/catalog";

export async function fetchCatalogTitles(): Promise<CatalogTitle[]> {
  if (!isSupabaseConfigured) return [];
  const client = requireSupabase();

  // RLS already restricts results to movies with a drive_url and series
  // that have at least one episode with a drive_url.
  const { data, error } = await client
    .from("catalog_titles")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(error.message);
  }

  return (data ?? []) as CatalogTitle[];
}

export async function fetchCatalogTitleDetails(
  titleId: string
): Promise<CatalogTitleDetails> {
  const client = requireSupabase();

  const [titleRes, episodesRes] = await Promise.all([
    client.from("catalog_titles").select("*").eq("id", titleId).single(),
    client
      .from("catalog_episodes")
      .select("*")
      .eq("title_id", titleId)
      .not("drive_url", "is", null)
      .order("season_number", { ascending: true })
      .order("episode_number", { ascending: true }),
  ]);

  if (titleRes.error) {
    throw new Error(titleRes.error.message);
  }
  if (episodesRes.error) {
    throw new Error(episodesRes.error.message);
  }

  return {
    title: titleRes.data as CatalogTitle,
    episodes: (episodesRes.data ?? []) as CatalogEpisode[],
  };
}
