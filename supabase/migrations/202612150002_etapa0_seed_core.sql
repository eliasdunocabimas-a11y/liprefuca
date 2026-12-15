-- Seed inicial de Etapa 0: Catálogo de permisos granulares, liga base LIPRE FUCA y perfiles configurables iniciales

insert into public.permissions (code, module, name, description)
values
  ('leagues.manage', 'Ligas e Identidad', 'Administrar liga e identidad', 'Configurar datos de la liga, colores y cargar/reemplazar logo oficial'),
  ('roles.manage', 'Perfiles y Permisos', 'Gestionar perfiles y permisos', 'Crear, editar o desactivar perfiles dinámicos de la liga y sus permisos'),
  ('members.manage', 'Perfiles y Permisos', 'Gestionar usuarios de la liga', 'Asignar usuarios a perfiles y administrar su estado en la liga'),
  ('audit.view', 'Auditoría', 'Consultar auditoría', 'Visualizar historial inmutable de cambios y operaciones administrativas'),
  ('seasons.manage', 'Competición', 'Administrar temporadas', 'Crear y configurar temporadas de la liga'),
  ('categories.manage', 'Competición', 'Administrar categorías y divisiones', 'Crear y configurar modalidades, categorías y divisiones'),
  ('teams.manage', 'Equipos', 'Administrar equipos', 'Registrar equipos, escudos, delegados, entrenadores e importación masiva'),
  ('players.manage', 'Jugadores', 'Administrar jugadores y carnets', 'Registrar fichas de jugadores, importar Excel/CSV y emitir carnets QR'),
  ('tournaments.manage', 'Torneos', 'Administrar torneos y calendario', 'Crear torneos, fases, jornadas, canchas y reprogramar partidos'),
  ('matches.view_assigned', 'Arbitraje', 'Consultar partidos asignados', 'Ver partidos asignados al árbitro'),
  ('reports.submit', 'Arbitraje', 'Cargar informe arbitral', 'Registrar y enviar actas e incidencias de partidos asignados'),
  ('reports.view_approved', 'Resultados', 'Consultar resultados aprobados', 'Visualizar resultados oficiales y actas aprobadas'),
  ('reports.approve', 'Arbitraje', 'Aprobar informes arbitrales', 'Revisar y aprobar actas para actualizar tabla y estadísticas'),
  ('reports.audit_edit', 'Arbitraje', 'Corregir actas aprobadas', 'Modificar un acta aprobada dejando registro obligatorio en auditoría'),
  ('discipline.manage', 'Disciplina', 'Administrar disciplina y sanciones', 'Gestionar sanciones, suspensiones y habilitaciones'),
  ('payments.confirm', 'Pagos y Multas', 'Confirmar pagos de multas', 'Registrar pagos, comprobantes e inscripciones'),
  ('transfers.manage', 'Traspasos', 'Administrar traspasos', 'Crear, aprobar, rechazar o anular traspasos individuales y masivos'),
  ('videos.manage', 'Multimedia', 'Administrar videos y piezas gráficas', 'Cargar videos, asociar jugadas y generar piezas gráficas'),
  ('ads.manage', 'Patrocinadores y Publicidad', 'Administrar patrocinadores y campañas', 'Gestionar contratos, banners, anuncios de entrada y métricas'),
  ('reports.export', 'Reportes', 'Exportar reportes', 'Generar y descargar reportes en PDF y Excel')
on conflict (code) do nothing;

-- Liga inicial (LIPRE FUCA)
insert into public.leagues (name, short_name, slug, rif, country, city, primary_color, secondary_color, is_active)
values (
  'Liga Premier de Fútbol de Cabimas',
  'LIPRE FUCA',
  'lipre-fuca',
  'J-00040340906',
  'Venezuela',
  'Cabimas - Zulia',
  '#C8102E',
  '#FFFFFF',
  true
)
on conflict (slug) do nothing;

-- Perfiles iniciales configurables para LIPRE FUCA (editables y ampliables por el administrador)
with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
)
insert into public.roles (league_id, name, slug, description, is_system, is_active)
select
  tl.id,
  r.name,
  r.slug,
  r.description,
  r.is_system,
  true
from target_league tl
cross join (
  values
    ('Administrador de Liga', 'league-admin', 'Acceso completo a la administración de la liga, perfiles, competiciones y finanzas', true),
    ('Comité Disciplinario', 'disciplinary-committee', 'Gestión de sanciones, suspensiones y verificación disciplinaria', false),
    ('Coordinación Deportiva', 'sports-coordination', 'Gestión de torneos, programación de partidos y revisión de actas', false),
    ('Árbitro', 'referee', 'Consulta partidos asignados, carga informes arbitrales y ve resultados aprobados', true),
    ('Jugador', 'player', 'Acceso de solo lectura a su ficha, carnet digital, estadísticas y sanciones', true)
) as r(name, slug, description, is_system)
on conflict (league_id, slug) do nothing;

-- Asignación de permisos por defecto a los perfiles iniciales
with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
admin_role as (
  select r.id from public.roles r join target_league tl on tl.id = r.league_id where r.slug = 'league-admin'
)
insert into public.role_permissions (role_id, permission_id)
select ar.id, p.id
from admin_role ar
cross join public.permissions p
on conflict (role_id, permission_id) do nothing;

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
ref_role as (
  select r.id from public.roles r join target_league tl on tl.id = r.league_id where r.slug = 'referee'
)
insert into public.role_permissions (role_id, permission_id)
select rr.id, p.id
from ref_role rr
join public.permissions p on p.code in ('matches.view_assigned', 'reports.submit', 'reports.view_approved')
on conflict (role_id, permission_id) do nothing;

with target_league as (
  select id from public.leagues where slug = 'lipre-fuca'
),
player_role as (
  select r.id from public.roles r join target_league tl on tl.id = r.league_id where r.slug = 'player'
)
insert into public.role_permissions (role_id, permission_id)
select pr.id, p.id
from player_role pr
join public.permissions p on p.code in ('reports.view_approved')
on conflict (role_id, permission_id) do nothing;
