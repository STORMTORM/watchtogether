export type CatalogTitleType = "movie" | "series";

export interface CatalogTitle {
  id: string;
  tmdb_id: number;
  imdb_id: string | null;
  type: CatalogTitleType;
  title: string;
  year: number | null;
  poster_url: string | null;
  overview: string | null;
  drive_url: string | null;
  created_at: string;
}

export interface CatalogEpisode {
  id: string;
  title_id: string;
  season_number: number;
  episode_number: number;
  episode_title: string;
  runtime_min: number | null;
  still_url: string | null;
  overview: string | null;
  drive_url: string;
  created_at: string;
}

export interface CatalogTitleDetails {
  title: CatalogTitle;
  episodes: CatalogEpisode[];
}
