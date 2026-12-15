-- 20261215000200_series_badge_pictures.sql  (15 Dec 2026)
-- The three series badges show the character pictures (public/badges/*.webp) instead of a letter.
-- RUN ONLY AFTER the app version with the badge pictures is live (commit "Badges: character pictures"):
-- an older app would show the picture's address as text inside the badge.
-- Rollback: UPDATE badges SET badge_icon = 'G' / 'N' / 'D' for the same three rows.
UPDATE public.badges SET badge_icon = '/badges/gargi.webp'     WHERE badge_id = 'BADGE_P02';
UPDATE public.badges SET badge_icon = '/badges/nachiketa.webp' WHERE badge_id = 'BADGE_S02';
UPDATE public.badges SET badge_icon = '/badges/dhruva.webp'    WHERE badge_id = 'BADGE_P05';
SELECT badge_id, badge_name, badge_icon FROM public.badges WHERE badge_id IN ('BADGE_P02', 'BADGE_S02', 'BADGE_P05') ORDER BY badge_id;
