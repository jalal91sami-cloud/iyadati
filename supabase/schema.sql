-- =====================================================================
--  عيادتي (Iyadati) — مخطط قاعدة البيانات السحابية (Supabase / PostgreSQL)
--  نموذج "سجلات قابلة للمزامنة": كل سجل محلي (زيارة/مريض/تنبيه/عيادة) يُخزّن
--  كوثيقة JSONB واحدة، والدمج يتم داخل الخادم بنفس قواعد src/sync/merge.ts
--  شغّل هذا الملف مرة واحدة من SQL Editor في لوحة Supabase.
-- =====================================================================

-- 1) أعضاء العيادة (ربط حساب Supabase Auth بالعيادة ودوره)
create table if not exists public.clinic_members (
  clinic_id  text        not null,
  user_id    uuid        not null references auth.users(id) on delete cascade,
  role       text        not null default 'staff' check (role in ('owner','doctor','reception','display','staff')),
  created_at timestamptz not null default now(),
  primary key (clinic_id, user_id)
);
alter table public.clinic_members enable row level security;
create policy "members read own" on public.clinic_members for select using (user_id = auth.uid());

create or replace function public.is_member(p_clinic text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from clinic_members where clinic_id = p_clinic and user_id = auth.uid());
$$;

-- 2) السجلات القابلة للمزامنة
create sequence if not exists public.records_seq;

create table if not exists public.records (
  kind        text        not null check (kind in ('visits','patients','alerts','clinics')),
  id          text        not null,
  clinic_id   text        not null,
  hlc         text collate "C" not null,         -- Hybrid Logical Clock لآخر تعديل
  data        jsonb       not null,
  server_seq  bigint      not null default nextval('public.records_seq'), -- مؤشر السحب التدريجي
  updated_at  timestamptz not null default now(),
  updated_by  uuid        default auth.uid(),
  device_id   text,
  primary key (kind, id)
);
create index if not exists records_clinic_seq on public.records (clinic_id, server_seq);
create index if not exists records_visits_day on public.records (clinic_id, (data->>'day')) where kind = 'visits';

alter table public.records enable row level security;
-- القراءة لأعضاء العيادة فقط. الكتابة تتم حصراً عبر الدالة sync_push (لا insert/update مباشر).
create policy "members read records" on public.records for select using (public.is_member(clinic_id));

-- تحديث server_seq مع كل تعديل حتى يلتقطه السحب التدريجي
create or replace function public.records_bump_seq() returns trigger language plpgsql as $$
begin
  new.server_seq := nextval('public.records_seq');
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists trg_records_bump on public.records;
create trigger trg_records_bump before update on public.records
  for each row execute function public.records_bump_seq();

-- 3) دالة الدمج — نسخة مطابقة لـ src/sync/merge.ts
create or replace function public.merge_record(p_kind text, p_old jsonb, p_new jsonb)
returns jsonb language plpgsql immutable as $$
declare
  newest jsonb; q jsonb; d jsonb; res jsonb;
  q_keys text[] := array['status','priority','sortKey','calledAt','callCount','startedAt','finishedAt','qRev','qHlc'];
  d_keys text[] := array['name','phone','age','visitType','note','payment','patientId','dHlc'];
  acks numeric[];
begin
  if p_old is null then return p_new; end if;
  newest := case when (p_new->>'hlc') collate "C" > (p_old->>'hlc') collate "C" then p_new else p_old end;

  if p_kind = 'visits' then
    -- مجموعة "الطابور": الأعلى qRev ثم الأحدث qHlc
    if coalesce((p_new->>'qRev')::int,0) > coalesce((p_old->>'qRev')::int,0)
       or (coalesce((p_new->>'qRev')::int,0) = coalesce((p_old->>'qRev')::int,0)
           and (p_new->>'qHlc') collate "C" >= (p_old->>'qHlc') collate "C") then
      q := p_new; else q := p_old;
    end if;
    -- مجموعة "البيانات": الأحدث dHlc
    d := case when (p_new->>'dHlc') collate "C" >= (p_old->>'dHlc') collate "C" then p_new else p_old end;

    res := (newest - q_keys - d_keys)
        || coalesce((select jsonb_object_agg(k, d->k) from unnest(d_keys) k where d ? k), '{}'::jsonb)
        || coalesce((select jsonb_object_agg(k, q->k) from unnest(q_keys) k where q ? k), '{}'::jsonb);
    res := res || jsonb_build_object(
      'createdAt', least((p_old->>'createdAt')::bigint, (p_new->>'createdAt')::bigint),
      'hlc', greatest((p_old->>'hlc') collate "C", (p_new->>'hlc') collate "C"),
      'deleted', case when coalesce((p_old->>'deleted')::int,0) = 1 or coalesce((p_new->>'deleted')::int,0) = 1 then 1 else 0 end);
    return res;

  elsif p_kind = 'alerts' then
    select array_agg(x) into acks from unnest(array[(p_old->>'ackAt')::numeric, (p_new->>'ackAt')::numeric]) x where x is not null;
    res := newest;
    if acks is not null then res := res || jsonb_build_object('ackAt', (select min(a) from unnest(acks) a)); end if;
    return res;

  elsif p_kind = 'patients' then
    return newest || jsonb_build_object('visits', greatest(coalesce((p_old->>'visits')::int,0), coalesce((p_new->>'visits')::int,0)));

  else
    return newest; -- clinics: آخر كتابة تفوز
  end if;
end $$;

-- 4) نقطة الدفع الوحيدة: تستقبل دفعة سجلات من الـ Outbox وتدمجها بشكل ذري
create or replace function public.sync_push(p_rows jsonb, p_device text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r jsonb; cur records%rowtype; merged jsonb; n int := 0;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    if not is_member(r->>'clinic_id') then
      raise exception 'not a member of clinic %', r->>'clinic_id' using errcode = '42501';
    end if;
    select * into cur from records where kind = r->>'kind' and id = r->>'id' for update;
    merged := merge_record(r->>'kind', case when found then cur.data else null end, r->'data');
    insert into records (kind, id, clinic_id, hlc, data, device_id, updated_by)
    values (r->>'kind', r->>'id', r->>'clinic_id', merged->>'hlc', merged, p_device, auth.uid())
    on conflict (kind, id) do update
      set data = excluded.data, hlc = excluded.hlc, device_id = excluded.device_id, updated_by = excluded.updated_by
      where records.data is distinct from excluded.data;
    n := n + 1;
  end loop;
  return n;
end $$;
grant execute on function public.sync_push(jsonb, text) to authenticated;

-- 5) إنشاء عيادة جديدة: أول من يسجّلها يصبح مالكها (لا يمكن الانضمام لعيادة موجودة بهذه الدالة)
create or replace function public.create_clinic(p_clinic_id text) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if exists(select 1 from clinic_members where clinic_id = p_clinic_id) then
    return is_member(p_clinic_id);
  end if;
  insert into clinic_members (clinic_id, user_id, role) values (p_clinic_id, auth.uid(), 'owner');
  return true;
end $$;
grant execute on function public.create_clinic(text) to authenticated;

-- 6) المالك يضيف موظفاً (سكرتير/طبيب/شاشة) بحسابه المسجّل مسبقاً
create or replace function public.add_member(p_clinic_id text, p_email text, p_role text) returns void
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid;
begin
  if not exists(select 1 from clinic_members where clinic_id = p_clinic_id and user_id = auth.uid() and role = 'owner') then
    raise exception 'only the clinic owner can add members' using errcode = '42501';
  end if;
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'user % not found', p_email; end if;
  insert into clinic_members (clinic_id, user_id, role) values (p_clinic_id, uid, p_role)
  on conflict (clinic_id, user_id) do update set role = excluded.role;
end $$;
grant execute on function public.add_member(text, text, text) to authenticated;

-- 7) المزامنة اللحظية (Realtime) — تحترم سياسة القراءة أعلاه
alter publication supabase_realtime add table public.records;
