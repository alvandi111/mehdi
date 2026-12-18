-- Optional after personal snapshots and access-control. Existing RLS still applies.
begin;
create or replace function public.peymanyar_patch_ledger(expected_user_id uuid,expected_revision bigint,patch jsonb,new_files jsonb)
returns bigint language plpgsql security invoker set search_path='' as $$
declare doc jsonb; rev bigint; k text; e jsonb; a jsonb; i integer; n integer;
begin
 if auth.uid() is null or auth.uid() is distinct from expected_user_id then raise exception 'authentication_required'; end if;
 select revision,payload into rev,doc from public.peymanyar_personal_snapshots where user_id=auth.uid() for update;
 if not found or rev is distinct from expected_revision then raise exception 'revision_conflict';end if;
 if jsonb_typeof(patch->'fields') is distinct from 'object' or jsonb_typeof(patch->'edits') is distinct from 'object'
 or jsonb_typeof(patch->'removed') is distinct from 'array' then raise exception 'invalid_patch';end if;
 doc:=(doc-array(select jsonb_array_elements_text(patch->'removed')))||(patch->'fields');
 for k,e in select * from jsonb_each(patch->'edits') loop
  a:=doc->k;i:=(e->>'start')::integer;n:=(e->>'count')::integer;
  if jsonb_typeof(a) is distinct from 'array' or jsonb_typeof(e->'items') is distinct from 'array'
   or jsonb_array_length(a) is distinct from (e->>'length')::integer or i is null or n is null or i<0 or n<0 or i+n>jsonb_array_length(a)
   then raise exception 'invalid_patch_base';end if;
  select coalesce(jsonb_agg(v order by pos) filter(where pos<=i),'[]'::jsonb)
   ||(e->'items')||coalesce(jsonb_agg(v order by pos) filter(where pos>i+n),'[]'::jsonb)
   into a from jsonb_array_elements(a) with ordinality as rows(v,pos);
  doc:=jsonb_set(doc,array[k],a);
 end loop;
 update public.peymanyar_personal_snapshots set payload=doc,files=coalesce(new_files,files),revision=rev+1,updated_at=now()
 where user_id=auth.uid() and revision=rev;
 if not found then raise exception 'write_denied';end if;
 return rev+1;
end $$;
revoke all on function public.peymanyar_patch_ledger(uuid,bigint,jsonb,jsonb) from public,anon;
grant execute on function public.peymanyar_patch_ledger(uuid,bigint,jsonb,jsonb) to authenticated;
commit;
