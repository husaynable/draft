-- Enable unaccent extension for diacritics-insensitive search
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Function to search players regardless of diacritics / accents
CREATE OR REPLACE FUNCTION public.search_players(search_term text, season_param text)
RETURNS SETOF public.players AS $$
BEGIN
  RETURN QUERY
  SELECT *
  FROM public.players
  WHERE season = season_param
    AND (
      unaccent(lower(name)) ILIKE '%' || unaccent(lower(search_term)) || '%'
      OR lower(name) ILIKE '%' || lower(search_term) || '%'
    )
  ORDER BY
    CASE
      WHEN unaccent(lower(name)) ILIKE unaccent(lower(search_term)) || '%' THEN 1
      WHEN unaccent(lower(name)) ILIKE '% ' || unaccent(lower(search_term)) || '%' THEN 2
      ELSE 3
    END,
    name ASC
  LIMIT 25;
END;
$$ LANGUAGE plpgsql STABLE;
