-- Habilita acceso de service_role (usado únicamente en Edge Functions de servidor) sobre tablas y secuencias de public

grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to service_role;

alter default privileges in schema public
  grant usage, select on sequences to service_role;
