-- Apply to Supabase project fmnwdrhnkoucojaxczbk.
-- Manual receiving log; SKU master quantities and values are intentionally not stored here.
begin;
create table if not exists public.packaging_receipts (
  id uuid primary key,
  received_date date not null,
  received_time time without time zone not null,
  receiving_no text not null check (length(btrim(receiving_no)) between 1 and 80),
  product_code text not null check (length(btrim(product_code)) between 1 and 100),
  product_name text not null check (length(btrim(product_name)) between 1 and 500),
  quantity numeric(18,3) not null check (quantity > 0),
  unit text not null check (length(btrim(unit)) between 1 and 80),
  po_no text not null default '' check (length(po_no) <= 100),
  lot_no text not null default '' check (length(lot_no) <= 120),
  supplier_name text not null check (length(btrim(supplier_name)) between 1 and 200),
  remarks text not null default '' check (length(remarks) <= 500),
  actor_id uuid not null,
  actor_name text not null check (length(btrim(actor_name)) between 1 and 100),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists packaging_receipts_date_idx on public.packaging_receipts(received_date desc,received_time desc);
create index if not exists packaging_receipts_code_idx on public.packaging_receipts(product_code,received_date desc);
alter table public.packaging_receipts enable row level security;
revoke all on public.packaging_receipts from public,anon,authenticated;
grant all on public.packaging_receipts to service_role;
commit;
