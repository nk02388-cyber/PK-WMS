-- Extend U-1 by one row for putaway without creating inventory records.
insert into public.incoming_locations (zone, slot_code)
select 'U-1', 'U1-' || lpad(position_no::text, 2, '0')
from generate_series(13, 15) as positions(position_no)
on conflict (zone, slot_code) do nothing;
