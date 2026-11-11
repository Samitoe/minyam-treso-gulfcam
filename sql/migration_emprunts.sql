-- ============================================================================
-- MIGRATION — Suivi des emprunts bancaires
-- À exécuter une seule fois sur votre projet Supabase Minyam Tréso App.
-- ============================================================================

create table if not exists public.emprunts (
  id               uuid primary key default gen_random_uuid(),
  nom              text not null,
  compte_id        uuid references public.comptes(id),
  montant_initial  numeric(18,2) not null check (montant_initial > 0),
  taux_interet     numeric(6,3),
  date_debut       date not null,
  duree_mois       integer,
  notes            text,
  actif            boolean not null default true,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);

create table if not exists public.emprunts_echeances (
  id               uuid primary key default gen_random_uuid(),
  emprunt_id       uuid not null references public.emprunts(id) on delete cascade,
  date_echeance    date not null,
  montant_capital  numeric(18,2) not null default 0,
  montant_interet  numeric(18,2) not null default 0,
  statut           text not null default 'prevu' check (statut in ('prevu', 'paye', 'annule')),
  created_at       timestamptz not null default now()
);

create index if not exists idx_emprunts_echeances_date on public.emprunts_echeances(date_echeance);
create index if not exists idx_emprunts_echeances_emprunt on public.emprunts_echeances(emprunt_id);

alter table public.emprunts           enable row level security;
alter table public.emprunts_echeances enable row level security;

drop policy if exists "emprunts_lecture" on public.emprunts;
create policy "emprunts_lecture" on public.emprunts for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "emprunts_ecriture" on public.emprunts;
create policy "emprunts_ecriture" on public.emprunts for insert
  with check ( public.peut_modifier() );

drop policy if exists "emprunts_maj" on public.emprunts;
create policy "emprunts_maj" on public.emprunts for update
  using ( public.peut_modifier() );

drop policy if exists "emprunts_suppr" on public.emprunts;
create policy "emprunts_suppr" on public.emprunts for delete
  using ( public.peut_modifier() );

drop policy if exists "emprunts_echeances_lecture" on public.emprunts_echeances;
create policy "emprunts_echeances_lecture" on public.emprunts_echeances for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "emprunts_echeances_ecriture" on public.emprunts_echeances;
create policy "emprunts_echeances_ecriture" on public.emprunts_echeances for insert
  with check ( public.peut_modifier() );

drop policy if exists "emprunts_echeances_maj" on public.emprunts_echeances;
create policy "emprunts_echeances_maj" on public.emprunts_echeances for update
  using ( public.peut_modifier() );

drop policy if exists "emprunts_echeances_suppr" on public.emprunts_echeances;
create policy "emprunts_echeances_suppr" on public.emprunts_echeances for delete
  using ( public.peut_modifier() );

-- Terminé. Le menu "Emprunts bancaires" est disponible dans l'application.
