-- Publish incoming pallet status changes for the notification bell.
-- Existing table RLS remains enabled and continues to control which rows clients can receive.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'incoming_pallets'
     ) then
    alter publication supabase_realtime add table public.incoming_pallets;
  end if;
end;
$$;
