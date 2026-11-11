-- ============================================================================
-- MIGRATION — Suivi des Cautions, Dépôts à terme, et Lettres de Crédit (LC)
-- À exécuter une seule fois sur votre projet Supabase Minyam Tréso App.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- CAUTIONS BANCAIRES
-- ----------------------------------------------------------------------------
create table if not exists public.cautions (
  id                uuid primary key default gen_random_uuid(),
  nom               text not null,
  type_caution      text not null default 'autre' check (type_caution in ('soumission', 'bonne_execution', 'restitution_avance', 'douane', 'autre')),
  compte_id         uuid references public.comptes(id),
  beneficiaire      text,
  montant           numeric(18,2) not null check (montant > 0),
  taux_commission   numeric(6,3),
  date_emission     date not null,
  date_echeance     date,
  objet             text,
  notes             text,
  statut            text not null default 'active' check (statut in ('active', 'levee', 'expiree')),
  created_by        uuid references public.profiles(id),
  created_at        timestamptz not null default now()
);

create index if not exists idx_cautions_echeance on public.cautions(date_echeance);

alter table public.cautions enable row level security;

drop policy if exists "cautions_lecture" on public.cautions;
create policy "cautions_lecture" on public.cautions for select using ( auth.role() = 'authenticated' );
drop policy if exists "cautions_ecriture" on public.cautions;
create policy "cautions_ecriture" on public.cautions for insert with check ( public.peut_modifier() );
drop policy if exists "cautions_maj" on public.cautions;
create policy "cautions_maj" on public.cautions for update using ( public.peut_modifier() );
drop policy if exists "cautions_suppr" on public.cautions;
create policy "cautions_suppr" on public.cautions for delete using ( public.peut_modifier() );

-- ----------------------------------------------------------------------------
-- DÉPÔTS À TERME
-- ----------------------------------------------------------------------------
create table if not exists public.depots_terme (
  id                    uuid primary key default gen_random_uuid(),
  nom                   text not null,
  compte_id             uuid references public.comptes(id),
  montant_place         numeric(18,2) not null check (montant_place > 0),
  taux_interet          numeric(6,3) not null,
  date_placement        date not null,
  duree_jours           integer not null,
  renouvellement_auto   boolean not null default false,
  statut                text not null default 'actif' check (statut in ('actif', 'echu', 'renouvele', 'retire')),
  notes                 text,
  created_by            uuid references public.profiles(id),
  created_at            timestamptz not null default now()
);

alter table public.depots_terme enable row level security;

drop policy if exists "depots_lecture" on public.depots_terme;
create policy "depots_lecture" on public.depots_terme for select using ( auth.role() = 'authenticated' );
drop policy if exists "depots_ecriture" on public.depots_terme;
create policy "depots_ecriture" on public.depots_terme for insert with check ( public.peut_modifier() );
drop policy if exists "depots_maj" on public.depots_terme;
create policy "depots_maj" on public.depots_terme for update using ( public.peut_modifier() );
drop policy if exists "depots_suppr" on public.depots_terme;
create policy "depots_suppr" on public.depots_terme for delete using ( public.peut_modifier() );

-- ----------------------------------------------------------------------------
-- LETTRES DE CRÉDIT (LC) — suivi simple de couverture : montant de la LC
-- d'un côté, et l'ensemble des remboursements reçus de l'autre (ventes aux
-- marketeurs — Total, Tradex, Gulfcam, Neptune, Bocom… — et remboursements
-- du manque à gagner par le MINFI ou la CSPH).
-- ----------------------------------------------------------------------------
create table if not exists public.lettres_credit (
  id               uuid primary key default gen_random_uuid(),
  reference        text not null,
  compte_id        uuid references public.comptes(id),
  trader           text,
  produit          text check (produit in ('super', 'gasoil', 'jet_a1', 'petrole', 'gpl', 'mixte')),
  montant          numeric(18,2) not null check (montant > 0),
  date_emission    date not null,
  date_echeance    date,
  statut           text not null default 'en_cours' check (statut in ('en_cours', 'soldee', 'en_retard')),
  notes            text,
  created_by       uuid references public.profiles(id),
  created_at       timestamptz not null default now()
);

create index if not exists idx_lettres_credit_echeance on public.lettres_credit(date_echeance);

alter table public.lettres_credit enable row level security;

drop policy if exists "lc_lecture" on public.lettres_credit;
create policy "lc_lecture" on public.lettres_credit for select using ( auth.role() = 'authenticated' );
drop policy if exists "lc_ecriture" on public.lettres_credit;
create policy "lc_ecriture" on public.lettres_credit for insert with check ( public.peut_modifier() );
drop policy if exists "lc_maj" on public.lettres_credit;
create policy "lc_maj" on public.lettres_credit for update using ( public.peut_modifier() );
drop policy if exists "lc_suppr" on public.lettres_credit;
create policy "lc_suppr" on public.lettres_credit for delete using ( public.peut_modifier() );

-- Remboursements reçus contre une LC : chaque ligne = un versement d'un
-- marketeur (vente de la cargaison) ou une compensation MINFI/CSPH (manque à
-- gagner). "source_libre" permet de saisir un marketeur non listé.
create table if not exists public.lc_remboursements (
  id                uuid primary key default gen_random_uuid(),
  lettre_credit_id  uuid not null references public.lettres_credit(id) on delete cascade,
  categorie_source  text not null check (categorie_source in ('marketeur', 'minfi', 'csph')),
  source_libre      text,
  montant           numeric(18,2) not null check (montant > 0),
  date_reglement    date not null,
  reference         text,
  notes             text,
  created_by        uuid references public.profiles(id),
  created_at        timestamptz not null default now()
);

create index if not exists idx_lc_remboursements_lc on public.lc_remboursements(lettre_credit_id);

alter table public.lc_remboursements enable row level security;

drop policy if exists "lc_remb_lecture" on public.lc_remboursements;
create policy "lc_remb_lecture" on public.lc_remboursements for select using ( auth.role() = 'authenticated' );
drop policy if exists "lc_remb_ecriture" on public.lc_remboursements;
create policy "lc_remb_ecriture" on public.lc_remboursements for insert with check ( public.peut_saisir() );
drop policy if exists "lc_remb_maj" on public.lc_remboursements;
create policy "lc_remb_maj" on public.lc_remboursements for update using ( public.peut_saisir() );
drop policy if exists "lc_remb_suppr" on public.lc_remboursements;
create policy "lc_remb_suppr" on public.lc_remboursements for delete using ( public.peut_saisir() );

-- Terminé. Les menus "Cautions", "Dépôts à terme" et "Lettres de crédit" sont
-- disponibles dans l'application.
