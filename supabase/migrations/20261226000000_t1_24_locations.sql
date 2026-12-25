-- Register four new T-1 positions for putaway without creating inventory records.
insert into public.incoming_locations (zone, slot_code)
select 'T-1', 'T1-' || lpad(position_no::text, 2, '0')
from generate_series(21, 24) as positions(position_no)
on conflict (zone, slot_code) do nothing;
