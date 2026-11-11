-- ============================================================================
-- MIGRATION — Ajout du rôle "Saisie"
-- À exécuter une seule fois sur un projet Supabase existant (déjà initialisé
-- avec schema.sql). Si vous partez d'un projet tout neuf, inutile d'exécuter
-- ce fichier : la version à jour de schema.sql suffit.
-- ============================================================================

-- 1. Autoriser la nouvelle valeur de rôle
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'acces_complet', 'saisie', 'lecture_seule'));

-- 2. Fonction : autorise admin, accès complet, ET saisie à écrire sur les
--    transactions et prévisions (mais pas sur les comptes ni les catégories).
create or replace function public.peut_saisir()
returns boolean language sql security definer stable set search_path = public
as $$
  select coalesce(
    (select role from public.profiles where id = auth.uid()) in ('admin', 'acces_complet', 'saisie'), false
  );
$$;

-- 3. Mise à jour des politiques d'écriture : transactions, prévisions,
--    prévisions long terme et échéances utilisent désormais peut_saisir().
--    Les comptes et les catégories NE changent PAS (toujours peut_modifier() / est_admin()).

drop policy if exists "transactions_ecriture" on public.transactions;
create policy "transactions_ecriture" on public.transactions for insert with check ( public.peut_saisir() );
drop policy if exists "transactions_maj" on public.transactions;
create policy "transactions_maj" on public.transactions for update using ( public.peut_saisir() );
drop policy if exists "transactions_suppr" on public.transactions;
create policy "transactions_suppr" on public.transactions for delete using ( public.peut_saisir() );

drop policy if exists "previsions_ecriture" on public.previsions;
create policy "previsions_ecriture" on public.previsions for insert with check ( public.peut_saisir() );
drop policy if exists "previsions_maj" on public.previsions;
create policy "previsions_maj" on public.previsions for update using ( public.peut_saisir() );
drop policy if exists "previsions_suppr" on public.previsions;
create policy "previsions_suppr" on public.previsions for delete using ( public.peut_saisir() );

drop policy if exists "plt_ecriture" on public.previsions_long_terme;
create policy "plt_ecriture" on public.previsions_long_terme for insert with check ( public.peut_saisir() );
drop policy if exists "plt_maj" on public.previsions_long_terme;
create policy "plt_maj" on public.previsions_long_terme for update using ( public.peut_saisir() );
drop policy if exists "plt_suppr" on public.previsions_long_terme;
create policy "plt_suppr" on public.previsions_long_terme for delete using ( public.peut_saisir() );

drop policy if exists "echeances_ecriture" on public.echeances_long_terme;
create policy "echeances_ecriture" on public.echeances_long_terme for insert with check ( public.peut_saisir() );
drop policy if exists "echeances_maj" on public.echeances_long_terme;
create policy "echeances_maj" on public.echeances_long_terme for update using ( public.peut_saisir() );
drop policy if exists "echeances_suppr" on public.echeances_long_terme;
create policy "echeances_suppr" on public.echeances_long_terme for delete using ( public.peut_saisir() );

-- Terminé. Vous pouvez désormais attribuer le rôle "saisie" à un utilisateur
-- depuis le menu Utilisateurs de l'application, ou directement en base :
-- update public.profiles set role = 'saisie' where email = 'quelquun@gulfcam.cm';
