-- Custom migration (drizzle-kit generate --custom): sort key of a media name,
-- for the grid sorted by name (US-16). Lower case without accents, and every
-- run of digits padded to 20 digits, so that « IMG_2 » comes before « IMG_10 »
-- (natural order). IMMUTABLE so that a generated column and an index can use it.
CREATE OR REPLACE FUNCTION media_name_key(name text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
AS $$
  SELECT coalesce(string_agg(
    CASE WHEN m.part[1] ~ '^[0-9]'
      THEN lpad(m.part[1], greatest(length(m.part[1]), 20), '0')
      ELSE translate(lower(m.part[1]), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy')
    END, '' ORDER BY m.ord), '')
  FROM regexp_matches(name, '[0-9]+|[^0-9]+', 'g') WITH ORDINALITY AS m(part, ord)
$$;
