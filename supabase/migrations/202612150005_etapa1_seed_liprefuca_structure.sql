-- Seed inicial de Etapa 1 para LIPRE FUCA (modalidades, temporada 2025, categorías y divisiones configurables según Reglamento)

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
)
insert into public.sports_modalities (league_id, code, name, description, is_active)
select
  tl.id,
  m.code,
  m.name,
  m.description,
  true
from target_league tl
cross join (
  values
    ('football_11', 'Fútbol de Campo', 'Modalidad principal regulada por el Reglamento y Bases de Campeonato LIPREFUCA'),
    ('futsal', 'Fútbol Sala', 'Modalidad configurable; parámetros específicos de competencia pendientes de carga por directiva')
) as m(code, name, description)
on conflict (league_id, code) do nothing;

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
)
insert into public.seasons (league_id, name, slug, start_date, status, is_current)
select
  tl.id,
  'Temporada 2025',
  'temporada-2025',
  date '2025-01-01',
  'active',
  true
from target_league tl
on conflict (league_id, slug) do nothing;

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
campo_mod as (
  select sm.id, sm.league_id
  from public.sports_modalities sm
  join target_league tl on tl.id = sm.league_id
  where sm.code = 'football_11'
)
insert into public.categories (
  league_id, modality_id, name, slug,
  birth_year_min, birth_year_max, female_extra_years,
  players_on_field, min_players_to_start, match_periods, period_duration_minutes,
  ball_size, substitutions_limit, allows_reentry, has_offside, allows_goalkeeper_passback,
  disciplinary_mode, sort_order, is_active
)
select
  cm.league_id, cm.id, c.name, c.slug,
  c.y_min, c.y_max, c.fem_extra,
  c.on_field, c.min_start, 2, c.dur,
  c.ball, c.subs_limit, c.reentry, c.offside, c.passback,
  c.disc_mode, c.s_order, true
from campo_mod cm
cross join (
  values
    ('Sub 8', 'sub-8', 2019, 2020, 2, 7, 7, 15, '3', null::integer, true, false, true, 'pedagogical', 1),
    ('Sub 10', 'sub-10', 2017, 2018, 2, 9, 7, 20, '3', null::integer, true, false, true, 'pedagogical', 2),
    ('Sub 12', 'sub-12', 2015, 2016, 2, 11, 7, 25, '3-4', null::integer, false, true, false, 'standard', 3),
    ('Sub 14', 'sub-14', 2013, 2014, 2, 11, 7, 30, '5', null::integer, false, true, false, 'standard', 4),
    ('Sub 16', 'sub-16', 2011, 2012, 2, 11, 7, 35, '5', null::integer, false, true, false, 'standard', 5),
    ('Sub 18', 'sub-18', 2009, 2010, 2, 11, 7, 35, '5', null::integer, false, true, false, 'standard', 6),
    ('Libre', 'libre', null::integer, 2010, 2, 11, 7, 35, '5', 8, false, true, false, 'standard', 7),
    ('Veterano', 'veterano', 1985, 1996, 2, 11, 7, 35, '5', 8, false, true, false, 'standard', 8),
    ('Súper Veterano', 'super-veterano', 1975, 1986, 2, 11, 7, 35, '5', 8, false, true, false, 'standard', 9),
    ('Máster', 'master', null::integer, 1976, 2, 11, 7, 35, '5', null::integer, true, true, false, 'standard', 10)
) as c(name, slug, y_min, y_max, fem_extra, on_field, min_start, dur, ball, subs_limit, reentry, offside, passback, disc_mode, s_order)
on conflict (league_id, modality_id, slug) do nothing;

-- Divisiones para Libre (Primera y Segunda, Art. 9 y Art. 27) y Única para las demás categorías
with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
libre_cat as (
  select c.id, c.league_id
  from public.categories c
  join target_league tl on tl.id = c.league_id
  where c.slug = 'libre'
)
insert into public.divisions (league_id, category_id, name, slug, period_duration_override_minutes, promotion_slots, relegation_slots, sort_order, is_active)
select
  lc.league_id, lc.id, d.name, d.slug, d.dur_override, d.promo, d.releg, d.s_order, true
from libre_cat lc
cross join (
  values
    ('Primera', 'primera', 40, 0, 2, 1),
    ('Segunda', 'segunda', 35, 2, 0, 2)
) as d(name, slug, dur_override, promo, releg, s_order)
on conflict (category_id, slug) do nothing;

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
other_cats as (
  select c.id, c.league_id
  from public.categories c
  join target_league tl on tl.id = c.league_id
  where c.slug <> 'libre'
)
insert into public.divisions (league_id, category_id, name, slug, period_duration_override_minutes, promotion_slots, relegation_slots, sort_order, is_active)
select
  oc.league_id, oc.id, 'Única', 'unica', null, 0, 0, 1, true
from other_cats oc
on conflict (category_id, slug) do nothing;
