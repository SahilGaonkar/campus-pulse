begin;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'announcement_attachments'
     ) then
    alter publication supabase_realtime add table public.announcement_attachments;
  end if;
end;
$$;

commit;
