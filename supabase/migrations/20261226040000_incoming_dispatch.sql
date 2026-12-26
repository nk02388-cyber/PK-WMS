begin;
alter table public.incoming_pallets add column if not exists issued_quantity numeric(18,3) not null default 0;
alter table public.incoming_pallets add constraint incoming_issued_quantity_check check(issued_quantity>=0 and issued_quantity<=quantity);
alter table public.incoming_pallets drop constraint incoming_pallets_status_check;
alter table public.incoming_pallets add constraint incoming_pallets_status_check check(status in ('pending','stored','issued'));
alter table public.incoming_pallets drop constraint incoming_pallets_check;
alter table public.incoming_pallets add constraint incoming_pallets_check check(
 (status='pending' and zone is null and slot_code is null and stored_at is null and issued_quantity<quantity) or
 (status='issued' and zone is null and slot_code is null and stored_at is null and issued_quantity=quantity) or
 (status='stored' and zone is not null and slot_code is not null and stored_at is not null and issued_quantity<quantity));
create table public.incoming_dispatches(
 id uuid primary key default gen_random_uuid(),request_id uuid not null unique,
 tag_id uuid not null references public.incoming_pallets(id),kind text not null check(kind in ('direct','link')),
 quantity numeric(18,3) not null check(quantity>0),issued_on date not null,department text not null,
 document_no text not null,actor_id uuid not null,actor_name text not null,recorded_at timestamptz not null default clock_timestamp(),
 link_key text,linked_evidence jsonb,
 check((kind='direct' and link_key is null) or(kind='link' and link_key is not null and linked_evidence is not null))
);
create index incoming_dispatches_tag on public.incoming_dispatches(tag_id);
create index incoming_dispatches_link on public.incoming_dispatches(link_key) where link_key is not null;
alter table public.incoming_dispatches enable row level security;
revoke all on public.incoming_dispatches from public,anon,authenticated;
grant select on public.incoming_dispatches to authenticated;
create policy incoming_dispatch_read on public.incoming_dispatches for select to authenticated using(public.has_menu_access('incoming'));

create function public.incoming_issue_candidates(p_tag_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare tag public.incoming_pallets; result jsonb;
begin
 if not public.has_menu_access('incoming') then raise exception 'APP_FORBIDDEN' using errcode='42501';end if;
 select * into strict tag from public.incoming_pallets where id=p_tag_id;
 if tag.status<>'pending' then return '[]'::jsonb;end if;
 with events as (
 select p.zone,p.slot_code,i->>'code' code,i->>'lotNo' lot,i->>'receiveReference' receipt,e,
 md5(jsonb_build_array(i->>'code',coalesce(e->>'unit',i->>'unit'),e->>'recordedAt')::text) event_key
 from public.pallet_slots p cross join lateral jsonb_array_elements(p.items)i
 cross join lateral jsonb_array_elements(coalesce(i->'withdrawals','[]'::jsonb))e
 where i->>'code'=tag.product_code and coalesce(e->>'unit',i->>'unit')=tag.unit
 and ((i->>'inboundTagId')=tag.id::text or i->>'receiveReference'=tag.receiving_no or (tag.lot_no<>'' and i->>'lotNo'=tag.lot_no))
 and e->>'date'>=tag.received_on::text
 and nullif(e->>'recordedAt','') is not null
 and e->>'date' ~ '^\d{4}-\d{2}-\d{2}$' and e->>'qty' ~ '^\d+(\.\d+)?$'
 ), eligible as (
 select events.*, (e->>'qty')::numeric-coalesce((select sum(d.quantity) from public.incoming_dispatches d where d.link_key=events.event_key),0) available
 from events
 ) select coalesce(jsonb_agg(jsonb_build_object('key',event_key,'zone',zone,'slot',slot_code,'date',e->>'date','department',e->>'by','reference',e->>'reference','quantity',(e->>'qty')::numeric,'available',available,'evidence',e) order by e->>'date' desc),'[]'::jsonb)
 into result from eligible where available>0 and nullif(btrim(e->>'by'),'') is not null and nullif(btrim(e->>'reference'),'') is not null;
 return result;
end;$$;

create function public.record_incoming_dispatch(p_tag_id uuid,p_kind text,p_quantity numeric,p_issued_on date,p_department text,p_document_no text,p_link_key text,p_request_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare tag public.incoming_pallets; actor text; existing public.incoming_dispatches; candidate jsonb; saved public.incoming_dispatches;
begin
 if not public.has_menu_access('incoming') then raise exception 'APP_FORBIDDEN' using errcode='42501';end if;
 select username into strict actor from public.app_users where id=auth.uid() and active;
 if p_request_id is null then raise exception 'DISPATCH_INVALID: request id required';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request_id::text,0));
 select * into existing from public.incoming_dispatches where request_id=p_request_id;
 if found then
  if existing.tag_id is distinct from p_tag_id or existing.kind is distinct from p_kind or existing.quantity is distinct from p_quantity or existing.actor_id is distinct from auth.uid() or existing.link_key is distinct from p_link_key or (p_kind='direct' and (existing.issued_on is distinct from p_issued_on or existing.department is distinct from btrim(p_department) or existing.document_no is distinct from btrim(p_document_no))) then raise exception 'DISPATCH_RETRY_MISMATCH';end if;
  return to_jsonb(existing);
 end if;
 select * into strict tag from public.incoming_pallets where id=p_tag_id for update;
 if tag.status<>'pending' then raise exception 'DISPATCH_CLOSED: tag no longer pending';end if;
 if p_kind not in ('direct','link') or p_kind is null or p_quantity is null or p_quantity::text in ('NaN','Infinity','-Infinity') or p_quantity<=0 or p_quantity*1000<>trunc(p_quantity*1000) or p_quantity>tag.quantity-tag.issued_quantity then raise exception 'DISPATCH_QUANTITY: exceeds pending balance or invalid quantity';end if;
 if p_kind='link' then
  if nullif(p_link_key,'') is null then raise exception 'DISPATCH_LINK_REQUIRED';end if;
  perform pg_advisory_xact_lock(hashtextextended(p_link_key,1));
  select c into candidate from jsonb_array_elements(public.incoming_issue_candidates(p_tag_id))c where c->>'key'=p_link_key limit 1;
  if candidate is null or p_quantity>(candidate->>'available')::numeric then raise exception 'DISPATCH_LINK_STALE: withdrawal changed or already allocated';end if;
  -- Serialize with ordinary versioned pallet changes and recheck the evidence.
  perform 1 from public.pallet_slots where zone=candidate->>'zone' and slot_code=candidate->>'slot' for update;
  candidate:=null;
  select c into candidate from jsonb_array_elements(public.incoming_issue_candidates(p_tag_id))c where c->>'key'=p_link_key limit 1;
  if candidate is null or p_quantity>(candidate->>'available')::numeric then raise exception 'DISPATCH_LINK_STALE';end if;
  p_issued_on:=(candidate->>'date')::date;p_department:=candidate->>'department';p_document_no:=candidate->>'reference';
 else p_link_key:=null;
 end if;
 if p_issued_on is null or p_issued_on<tag.received_on or p_issued_on>(now() at time zone 'Asia/Bangkok')::date or length(btrim(coalesce(p_department,''))) not between 1 and 100 or length(btrim(coalesce(p_document_no,''))) not between 1 and 120 then raise exception 'DISPATCH_FIELDS: date, department and reference required';end if;
 insert into public.incoming_dispatches(request_id,tag_id,kind,quantity,issued_on,department,document_no,actor_id,actor_name,link_key,linked_evidence)
 values(p_request_id,p_tag_id,p_kind,p_quantity,p_issued_on,btrim(p_department),btrim(p_document_no),auth.uid(),actor,p_link_key,candidate) returning * into saved;
 update public.incoming_pallets set issued_quantity=issued_quantity+p_quantity,status=case when issued_quantity+p_quantity=quantity then 'issued' else 'pending' end where id=p_tag_id;
 return to_jsonb(saved);
end;$$;
revoke all on function public.incoming_issue_candidates(uuid) from public,anon,authenticated;
revoke all on function public.record_incoming_dispatch(uuid,text,numeric,date,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.incoming_issue_candidates(uuid) to authenticated;
grant execute on function public.record_incoming_dispatch(uuid,text,numeric,date,text,text,text,uuid) to authenticated;

-- Preserve the deployed putaway implementation, auth guard and audit integration.
-- Only the stock quantity constructed for a pending tag changes to its unissued balance.
do $patch$
declare original text; updated text;
begin
 original:=pg_get_functiondef('public.putaway_incoming_pallet(uuid,text,text,text)'::regprocedure);
 updated:=replace(original,'''qty'',tag.quantity,''remainingQty'',tag.quantity','''qty'',tag.quantity-tag.issued_quantity,''remainingQty'',tag.quantity-tag.issued_quantity');
 if updated=original then raise exception 'PUTAWAY_PATCH_MISMATCH';end if;
 execute updated;
end;$patch$;
notify pgrst,'reload schema';
commit;
