-- Supplemental catalog for packaging-receiving only.
-- It overlays the read-only PK WMS catalog and stores manual Supplier suggestions.
begin;
create table if not exists public.packaging_receiving_skus (
  product_code text primary key check (product_code = upper(btrim(product_code)) and length(btrim(product_code)) between 1 and 100),
  product_name text not null check (length(btrim(product_name)) between 1 and 500),
  unit text not null check (length(btrim(unit)) between 1 and 80),
  actor_id uuid not null,
  actor_name text not null check (length(btrim(actor_name)) between 1 and 100),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create table if not exists public.packaging_receiving_suppliers (
  id uuid primary key default gen_random_uuid(),
  product_code text not null check (product_code = upper(btrim(product_code)) and length(btrim(product_code)) between 1 and 100),
  supplier_name text not null check (length(btrim(supplier_name)) between 1 and 200),
  actor_id uuid not null,
  actor_name text not null check (length(btrim(actor_name)) between 1 and 100),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique(product_code, supplier_name)
);
create index if not exists packaging_receiving_suppliers_code_idx on public.packaging_receiving_suppliers(product_code);
alter table public.packaging_receiving_skus enable row level security;
alter table public.packaging_receiving_suppliers enable row level security;
revoke all on public.packaging_receiving_skus, public.packaging_receiving_suppliers from public, anon, authenticated;
grant all on public.packaging_receiving_skus, public.packaging_receiving_suppliers to service_role;
commit;
