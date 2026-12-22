-- Register U-1 for putaway and cycle counts without creating inventory records.
insert into public.incoming_locations (zone, slot_code)
select 'U-1', 'U1-' || lpad(position_no::text, 2, '0')
from generate_series(1, 12) as positions(position_no)
on conflict (zone, slot_code) do nothing;
