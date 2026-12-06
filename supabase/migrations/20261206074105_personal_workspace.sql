-- Personal workspace: no commercial quotas. Preserve historical fields for rollback.
-- File-size and in-flight safeguards, ownership, RLS and OCR spend controls remain.
begin;

alter policy company_create on public.organizations
  with check (accountant_id=(select auth.uid()) and created_by=(select auth.uid()));
drop trigger if exists trigger_member_limit on public.organization_members;

-- Hosted Auth configuration is separate from config.toml. Prevent new identities
-- at the database boundary as well, including requests from older clients.
create function private.reject_personal_signup() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 raise exception 'Declarix es un espacio privado. El registro está deshabilitado.';
end $$;
revoke all on function private.reject_personal_signup() from public, anon, authenticated;
create trigger declarix_private_signup before insert on auth.users
for each row execute function private.reject_personal_signup();

create or replace function public.prepare_extraction(p_user uuid,p_company uuid,p_id uuid,p_name text,p_mime text,p_bytes bigint)
returns public.extraction_jobs language plpgsql security invoker set search_path='' as $$
declare a public.accountant_accounts; j public.extraction_jobs; begin
 select * into a from public.accountant_accounts where user_id=p_user for update;
 if a.user_id is null or a.status='suspended' then raise exception 'ACCOUNT_DISABLED'; end if;
 if not exists(select 1 from public.organizations where id=p_company and accountant_id=p_user and not archived) then raise exception 'COMPANY_FORBIDDEN'; end if;
 if p_mime not in ('image/jpeg','image/png','image/webp','application/pdf','application/xml','text/xml') or p_bytes<1 or
    p_bytes>(case when p_mime in ('image/jpeg','image/png','image/webp') then 52428800 else 20971520 end) then raise exception 'INVALID_FILE'; end if;
 if (select count(*) from public.extraction_jobs where user_id=p_user and status in ('uploading','cancelled') and cleaned_at is null)>=20 then raise exception 'UPLOAD_LIMIT'; end if;
 insert into public.extraction_jobs(id,user_id,organization_id,object_path,filename,mime_type,file_bytes)
 values(p_id,p_user,p_company,p_user::text||'/'||p_company::text||'/'||p_id::text,p_name,p_mime,p_bytes) returning * into j;
 update public.accountant_accounts set storage_bytes=storage_bytes+p_bytes where user_id=p_user;
 return j;
end $$;

commit;
