-- ============================================================================
-- MINYAM TRÉSO APP — GULFCAM SAS
-- Schéma Supabase complet : comptes, catégories analytiques, transactions,
-- prévisions court terme et long terme (à échéances), contrôle d'accès (RBAC)
-- Rôles : admin | acces_complet | lecture_seule
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. PROFILS UTILISATEURS (rôles)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  nom         text not null default '',
  email       text not null,
  role        text not null default 'lecture_seule'
              check (role in ('admin', 'acces_complet', 'saisie', 'lecture_seule')),
  created_at  timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, nom, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'nom', ''), 'lecture_seule');
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.role_utilisateur_courant()
returns text language sql security definer stable set search_path = public
as $$ select role from public.profiles where id = auth.uid(); $$;

create or replace function public.est_admin()
returns boolean language sql security definer stable set search_path = public
as $$ select coalesce((select role from public.profiles where id = auth.uid()) = 'admin', false); $$;

create or replace function public.peut_modifier()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid()) in ('admin', 'acces_complet'), false
  );
$$;

-- peut_saisir : autorise en plus le rôle "saisie" (transactions et prévisions
-- uniquement — ce rôle ne donne aucun droit sur les comptes ni les catégories).
create or replace function public.peut_saisir()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid()) in ('admin', 'acces_complet', 'saisie'), false
  );
$$;

-- ----------------------------------------------------------------------------
-- 2. CATÉGORIES ANALYTIQUES
-- (Exploitation / Hors exploitation / Charges de structure)
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id           uuid primary key default gen_random_uuid(),
  nom          text not null,
  type_activite text not null check (type_activite in ('exploitation', 'hors_exploitation', 'structure')),
  actif        boolean not null default true,
  ordre        integer not null default 0,
  created_at   timestamptz not null default now(),
  unique (nom, type_activite)
);

insert into public.categories (nom, type_activite, ordre) values
  -- Activités d'exploitation
  ('Réseau de stations-service', 'exploitation', 1),
  ('Consommateurs',              'exploitation', 2),
  ('Lubrifiants',                'exploitation', 3),
  ('Importation de PP',          'exploitation', 4),
  ('Exportation de PP',          'exploitation', 5),
  ('Transport Maritime de conteneurs', 'exploitation', 6),
  ('Transport Maritime de PP',   'exploitation', 7),
  ('Transit',                    'exploitation', 8),
  ('Agence Maritime',            'exploitation', 9),
  ('Soutes maritimes',           'exploitation', 10),
  ('Produits accessoires',       'exploitation', 11),
  -- Hors exploitation
  ('Crédit bancaire',            'hors_exploitation', 1),
  ('Augmentation de capital',    'hors_exploitation', 2),
  ('Comptes courants associés',  'hors_exploitation', 3),
  ('Investissements',            'hors_exploitation', 4),
  ('Dividendes',                 'hors_exploitation', 5),
  ('Subventions',                'hors_exploitation', 6),
  ('Cession d''immobilisations', 'hors_exploitation', 7),
  ('Remboursement d''emprunts',  'hors_exploitation', 8),
  ('Opérations exceptionnelles', 'hors_exploitation', 9),
  -- Charges de structure
  ('Frais généraux',             'structure', 1),
  ('Charges du personnel',       'structure', 2),
  ('Frais financiers',           'structure', 3),
  ('Impôts sur les sociétés',    'structure', 4)
on conflict (nom, type_activite) do nothing;

-- ----------------------------------------------------------------------------
-- 3. COMPTES (banques, mobile money, caisse)
-- ----------------------------------------------------------------------------
create table if not exists public.comptes (
  id             uuid primary key default gen_random_uuid(),
  nom            text not null,
  etablissement  text not null,
  type_compte    text not null default 'banque' check (type_compte in ('banque', 'mobile_money', 'caisse')),
  numero         text,
  devise         text not null default 'XAF',
  solde_initial  numeric(18,2) not null default 0,
  date_solde_initial date not null default current_date,
  actif          boolean not null default true,
  ordre          integer not null default 0,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. TRANSACTIONS (journal quotidien — encaissements / décaissements réalisés)
-- ----------------------------------------------------------------------------
create table if not exists public.transactions (
  id             uuid primary key default gen_random_uuid(),
  compte_id      uuid not null references public.comptes(id) on delete cascade,
  categorie_id   uuid references public.categories(id),
  date_operation date not null default current_date,
  piece          text,                     -- référence pièce justificative
  libelle        text not null,
  sens           text not null check (sens in ('encaissement', 'decaissement')),
  montant        numeric(18,2) not null check (montant > 0),
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

create index if not exists idx_transactions_compte on public.transactions(compte_id);
create index if not exists idx_transactions_date on public.transactions(date_operation);
create index if not exists idx_transactions_categorie on public.transactions(categorie_id);

-- ----------------------------------------------------------------------------
-- 5. PRÉVISIONS COURT TERME (jour / semaine en cours)
-- ----------------------------------------------------------------------------
create table if not exists public.previsions (
  id             uuid primary key default gen_random_uuid(),
  compte_id      uuid references public.comptes(id) on delete cascade,
  categorie_id   uuid references public.categories(id),
  date_prevue    date not null,
  libelle        text not null,
  sens           text not null check (sens in ('encaissement', 'decaissement')),
  montant        numeric(18,2) not null check (montant > 0),
  -- 'depose' : chèque ou virement remis en banque, pas encore crédité/débité
  statut         text not null default 'prevu' check (statut in ('prevu', 'depose', 'realise', 'annule')),
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

create index if not exists idx_previsions_date on public.previsions(date_prevue);

-- ----------------------------------------------------------------------------
-- 6. PRÉVISIONS LONG TERME (au-delà d'une semaine, à échéances multiples)
-- ----------------------------------------------------------------------------
create table if not exists public.previsions_long_terme (
  id             uuid primary key default gen_random_uuid(),
  libelle        text not null,
  categorie_id   uuid references public.categories(id),
  compte_id      uuid references public.comptes(id),
  sens           text not null check (sens in ('encaissement', 'decaissement')),
  notes          text,
  created_by     uuid references public.profiles(id),
  created_at     timestamptz not null default now()
);

create table if not exists public.echeances_long_terme (
  id                        uuid primary key default gen_random_uuid(),
  prevision_long_terme_id   uuid not null references public.previsions_long_terme(id) on delete cascade,
  date_echeance             date not null,
  montant                   numeric(18,2) not null check (montant > 0),
  statut                    text not null default 'prevu' check (statut in ('prevu', 'realise', 'annule')),
  created_at                timestamptz not null default now()
);

create index if not exists idx_echeances_date on public.echeances_long_terme(date_echeance);

-- ----------------------------------------------------------------------------
-- EMPRUNTS BANCAIRES — suivi des emprunts contractés et de leur échéancier
-- de remboursement (capital + intérêts), par compte bancaire.
-- ----------------------------------------------------------------------------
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

create index if not exists idx_echeances_prevision on public.echeances_long_terme(prevision_long_terme_id);

-- ============================================================================
-- ROW LEVEL SECURITY
-- ============================================================================
alter table public.profiles              enable row level security;
alter table public.categories             enable row level security;
alter table public.comptes                enable row level security;
alter table public.transactions           enable row level security;
alter table public.previsions             enable row level security;
alter table public.previsions_long_terme  enable row level security;
alter table public.echeances_long_terme   enable row level security;
alter table public.emprunts               enable row level security;
alter table public.emprunts_echeances     enable row level security;

-- ---- PROFILES ----
drop policy if exists "profils_lecture" on public.profiles;
create policy "profils_lecture" on public.profiles for select
  using ( auth.uid() = id or public.est_admin() );

drop policy if exists "profils_maj_propre_nom" on public.profiles;
create policy "profils_maj_propre_nom" on public.profiles for update
  using ( auth.uid() = id )
  with check ( auth.uid() = id and role = public.role_utilisateur_courant() );

drop policy if exists "profils_maj_admin" on public.profiles;
create policy "profils_maj_admin" on public.profiles for update
  using ( public.est_admin() ) with check ( public.est_admin() );

-- ---- CATEGORIES (lecture pour tous, écriture réservée aux admins) ----
drop policy if exists "categories_lecture" on public.categories;
create policy "categories_lecture" on public.categories for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "categories_ecriture" on public.categories;
create policy "categories_ecriture" on public.categories for insert
  with check ( public.est_admin() );

drop policy if exists "categories_maj" on public.categories;
create policy "categories_maj" on public.categories for update
  using ( public.est_admin() );

drop policy if exists "categories_suppr" on public.categories;
create policy "categories_suppr" on public.categories for delete
  using ( public.est_admin() );

-- ---- COMPTES ----
drop policy if exists "comptes_lecture" on public.comptes;
create policy "comptes_lecture" on public.comptes for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "comptes_ecriture" on public.comptes;
create policy "comptes_ecriture" on public.comptes for insert
  with check ( public.peut_modifier() );

drop policy if exists "comptes_maj" on public.comptes;
create policy "comptes_maj" on public.comptes for update
  using ( public.peut_modifier() );

drop policy if exists "comptes_suppr" on public.comptes;
create policy "comptes_suppr" on public.comptes for delete
  using ( public.est_admin() );

-- ---- TRANSACTIONS ----
drop policy if exists "transactions_lecture" on public.transactions;
create policy "transactions_lecture" on public.transactions for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "transactions_ecriture" on public.transactions;
create policy "transactions_ecriture" on public.transactions for insert
  with check ( public.peut_saisir() );

drop policy if exists "transactions_maj" on public.transactions;
create policy "transactions_maj" on public.transactions for update
  using ( public.peut_saisir() );

drop policy if exists "transactions_suppr" on public.transactions;
create policy "transactions_suppr" on public.transactions for delete
  using ( public.peut_saisir() );

-- ---- PREVISIONS (court terme) ----
drop policy if exists "previsions_lecture" on public.previsions;
create policy "previsions_lecture" on public.previsions for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "previsions_ecriture" on public.previsions;
create policy "previsions_ecriture" on public.previsions for insert
  with check ( public.peut_saisir() );

drop policy if exists "previsions_maj" on public.previsions;
create policy "previsions_maj" on public.previsions for update
  using ( public.peut_saisir() );

drop policy if exists "previsions_suppr" on public.previsions;
create policy "previsions_suppr" on public.previsions for delete
  using ( public.peut_saisir() );

-- ---- PREVISIONS LONG TERME ----
drop policy if exists "plt_lecture" on public.previsions_long_terme;
create policy "plt_lecture" on public.previsions_long_terme for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "plt_ecriture" on public.previsions_long_terme;
create policy "plt_ecriture" on public.previsions_long_terme for insert
  with check ( public.peut_saisir() );

drop policy if exists "plt_maj" on public.previsions_long_terme;
create policy "plt_maj" on public.previsions_long_terme for update
  using ( public.peut_saisir() );

drop policy if exists "plt_suppr" on public.previsions_long_terme;
create policy "plt_suppr" on public.previsions_long_terme for delete
  using ( public.peut_saisir() );

-- ---- ECHEANCES LONG TERME ----
drop policy if exists "echeances_lecture" on public.echeances_long_terme;
create policy "echeances_lecture" on public.echeances_long_terme for select
  using ( auth.role() = 'authenticated' );

drop policy if exists "echeances_ecriture" on public.echeances_long_terme;
create policy "echeances_ecriture" on public.echeances_long_terme for insert
  with check ( public.peut_saisir() );

drop policy if exists "echeances_maj" on public.echeances_long_terme;
create policy "echeances_maj" on public.echeances_long_terme for update
  using ( public.peut_saisir() );

drop policy if exists "echeances_suppr" on public.echeances_long_terme;
create policy "echeances_suppr" on public.echeances_long_terme for delete
  using ( public.peut_saisir() );

-- ---- EMPRUNTS ----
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

-- ---- EMPRUNTS ECHEANCES ----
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

-- Facturation réclamée à chaque source contre une LC : distinct des
-- remboursements (lc_remboursements), qui représentent ce qui a été reçu.
-- Même structure, pour pouvoir calculer un solde (facturé − payé) par
-- marketeur, par MINFI et par CSPH.
create table if not exists public.lc_facturations (
  id                uuid primary key default gen_random_uuid(),
  lettre_credit_id  uuid not null references public.lettres_credit(id) on delete cascade,
  categorie_source  text not null check (categorie_source in ('marketeur', 'minfi', 'csph')),
  source_libre      text,
  montant           numeric(18,2) not null check (montant > 0),
  date_facturation  date not null,
  date_echeance     date,
  reference         text,
  notes             text,
  created_by        uuid references public.profiles(id),
  created_at        timestamptz not null default now()
);

create index if not exists idx_lc_facturations_lc on public.lc_facturations(lettre_credit_id);

alter table public.lc_facturations enable row level security;

drop policy if exists "lc_fact_lecture" on public.lc_facturations;
create policy "lc_fact_lecture" on public.lc_facturations for select using ( auth.role() = 'authenticated' );
drop policy if exists "lc_fact_ecriture" on public.lc_facturations;
create policy "lc_fact_ecriture" on public.lc_facturations for insert with check ( public.peut_saisir() );
drop policy if exists "lc_fact_maj" on public.lc_facturations;
create policy "lc_fact_maj" on public.lc_facturations for update using ( public.peut_saisir() );
drop policy if exists "lc_fact_suppr" on public.lc_facturations;
create policy "lc_fact_suppr" on public.lc_facturations for delete using ( public.peut_saisir() );

-- Remboursements reçus contre une LC : chaque ligne = un versement d'un
-- marketeur (vente de la cargaison) ou une compensation MINFI/CSPH (manque à
-- gagner). "source_libre" permet de saisir un marketeur non listé.
-- "facturation_id" relie (optionnellement) le règlement à une facture
-- précise, pour un règlement intégral ou partiel facture par facture.
create table if not exists public.lc_remboursements (
  id                uuid primary key default gen_random_uuid(),
  lettre_credit_id  uuid not null references public.lettres_credit(id) on delete cascade,
  facturation_id    uuid references public.lc_facturations(id) on delete set null,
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
create index if not exists idx_lc_remboursements_facturation on public.lc_remboursements(facturation_id);

alter table public.lc_remboursements enable row level security;

drop policy if exists "lc_remb_lecture" on public.lc_remboursements;
create policy "lc_remb_lecture" on public.lc_remboursements for select using ( auth.role() = 'authenticated' );
drop policy if exists "lc_remb_ecriture" on public.lc_remboursements;
create policy "lc_remb_ecriture" on public.lc_remboursements for insert with check ( public.peut_saisir() );
drop policy if exists "lc_remb_maj" on public.lc_remboursements;
create policy "lc_remb_maj" on public.lc_remboursements for update using ( public.peut_saisir() );
drop policy if exists "lc_remb_suppr" on public.lc_remboursements;
create policy "lc_remb_suppr" on public.lc_remboursements for delete using ( public.peut_saisir() );

-- ============================================================================
-- PREMIER ADMINISTRATEUR
-- Après avoir créé votre compte depuis l'application, exécutez la ligne
-- ci-dessous (en remplaçant l'e-mail) pour le promouvoir admin.
-- ============================================================================
-- update public.profiles set role = 'admin' where email = 'votre.email@gulfcam.cm';
