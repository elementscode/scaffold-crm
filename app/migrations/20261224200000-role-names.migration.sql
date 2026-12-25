-- The role names of the app, in every environment: sales, manager and
-- admin, the three names app/shared/guard.ts checks for. They are created
-- here so they exist before the first request.

insert into auth.roles (name)
values
  ('admin'),
  ('manager'),
  ('sales')
on conflict (name) do nothing;
