-- Persist store customization and dynamic pricing settings cleanly in site_config
-- Safe to run on both staging and future production upgrades.

alter table public.site_config add column if not exists store_config jsonb;
alter table public.site_config add column if not exists pricing_config jsonb;

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public' and table_name = 'material_rates'
  ) then
    if not exists (
      select 1
      from pg_policies
      where schemaname = 'public'
        and tablename = 'material_rates'
        and policyname = 'Admin can manage material_rates'
    ) then
      create policy "Admin can manage material_rates"
        on public.material_rates
        for all
        to authenticated
        using (true)
        with check (true);
    end if;
  end if;
end $$;
