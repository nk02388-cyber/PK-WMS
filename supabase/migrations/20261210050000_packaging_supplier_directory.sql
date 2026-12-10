-- Store the supplier-name directory imported from the accounting export.
-- Keep supplier records separate from per-SKU supplier recommendations.
create table if not exists public.packaging_supplier_directory (
  creditor_code text primary key
    check (creditor_code ~ '^S[0-9]{2}-[0-9]{4}$'),
  supplier_name text not null
    check (length(btrim(supplier_name)) between 1 and 200),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.packaging_supplier_directory enable row level security;
revoke all on table public.packaging_supplier_directory from public, anon, authenticated;
grant select, insert, update on table public.packaging_supplier_directory to service_role;
