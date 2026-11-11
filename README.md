# Minyam Tréso App

Logiciel complet de gestion de trésorerie pour **GULFCAM SAS**. Saisie
quotidienne des encaissements et décaissements, classés par activité
(exploitation / hors exploitation / charges de structure), tableau de bord
multi-comptes, prévisions court terme et long terme à échéances, brouillards
de caisse et de banques.

Stack : React + Vite, Supabase (base de données, authentification, sécurité),
Electron pour la version bureau Windows. Devise : FCFA (XAF).

---

## 0. Démarrage rapide sur Windows (sans ligne de commande)

- **`INSTALLATION.bat`** — à lancer une seule fois : vérifie Node.js, demande
  vos identifiants Supabase, installe les dépendances, puis propose de
  lancer l'app dans le navigateur ou de générer l'installateur `.exe`
  (voir section 8).
- **`LANCER.bat`** — pour les fois suivantes.

Prérequis unique : **Node.js** (LTS) — [nodejs.org](https://nodejs.org).

Vous devez avoir exécuté `sql/schema.sql` sur votre projet Supabase au
préalable (section 1) — c'est la seule étape qui se fait sur le site Supabase
et ne peut pas être automatisée par un script local.

---

## 1. Configuration de Supabase

1. Créez un projet sur [supabase.com](https://supabase.com).
2. **Authentication → Providers → Email** : désactivez **« Confirm email »**
   (recommandé pour un outil interne — évite les limites d'envoi d'e-mails).
3. **SQL Editor** → collez le contenu de `sql/schema.sql` → exécutez.
   Cela crée :
   - les tables `profiles`, `categories`, `comptes`, `transactions`,
     `previsions`, `previsions_long_terme`, `echeances_long_terme` ;
   - les 22 catégories analytiques pré-remplies (voir section 2) ;
   - un déclencheur qui crée un profil (rôle `lecture_seule` par défaut) à
     chaque inscription ;
   - les politiques de sécurité (Row Level Security) qui appliquent les rôles.
4. **Project Settings → API** → notez votre `Project URL` et votre
   `anon public key` (ou `sb_publishable_...`) : elles vont dans `.env`.

### Créer le premier administrateur

Tout nouveau compte est en **lecture seule** par défaut. Après avoir créé
votre propre compte depuis l'application, dans **SQL Editor** :

```sql
update public.profiles set role = 'admin' where email = 'votre.email@gulfcam.cm';
```

---

## 2. Catégories analytiques pré-configurées

**Activités d'exploitation**
Réseau de stations-service, Consommateurs, Lubrifiants, Importation de PP,
Exportation de PP, Transport Maritime, Transit, Agence Maritime, Soutes
maritimes.

**Hors exploitation**
Crédit bancaire, Augmentation de capital, Comptes courants associés,
Investissements, Dividendes, Subventions, Cession d'immobilisations,
Remboursement d'emprunts, Opérations exceptionnelles.

**Charges de structure**
Frais généraux, Charges du personnel, Frais financiers, Impôts sur les
sociétés.

Un administrateur peut ajouter, désactiver ou supprimer des catégories
depuis le menu **Catégories** de l'application, sans toucher au code.

---

## 3. Les quatre rôles

| Rôle | Consulter | Transactions / Prévisions | Comptes | Catégories | Utilisateurs |
|---|---|---|---|---|---|
| **Lecture seule** | Oui | Non | Non | Non | Non |
| **Saisie** | Oui | Oui (créer, modifier, supprimer) | Non | Non | Non |
| **Accès complet** | Oui | Oui | Créer, modifier (pas de suppression) | Non | Non |
| **Administrateur** | Oui | Oui | Oui, y compris suppression | Oui | Oui |

Le rôle **Saisie** est pensé pour une personne qui enregistre les opérations
au quotidien (transactions, prévisions court et long terme) sans avoir accès
aux réglages structurants de l'application (comptes bancaires, catégories).

Sécurité à deux niveaux : boutons masqués côté interface **et** politiques
Supabase (RLS) côté base de données — la sécurité réelle repose sur ce
second niveau, non contournable depuis le navigateur.

### Si votre projet Supabase existe déjà (mise à jour)

Le rôle Saisie a été ajouté après la création initiale du schéma. Si votre
projet Supabase a été configuré avant cet ajout, exécutez une fois, dans
**SQL Editor** :

```
sql/migration_role_saisie.sql
```

(Un projet Supabase tout neuf n'en a pas besoin : `schema.sql` contient déjà
tout, à jour.)

---

## 4. Le tableau de bord

Une page unique présentant, pour chaque compte actif :

- **Solde d'ouverture** de la période sélectionnée
- **Débit** et **Crédit** de la période (mouvements réels)
- **Solde réel du jour**
- **Prévisions d'encaissements / décaissements du jour**
- **Solde théorique de fin de journée** (solde réel ± prévisions du jour)
- **Prévisions d'encaissements / décaissements de la semaine en cours**

avec une ligne de total, un sélecteur de date de début de période, et des
cartes de synthèse en haut de page. Le tableau défile horizontalement sur
petits écrans (première colonne figée).

---

## 5. Prévisions court terme et long terme

- **Prévisions (jour/semaine)** — saisie simple, une date, un montant, pour
  ce qui alimente le tableau de bord.
- **Prévisions long terme** — pour les encaissements/décaissements attendus
  à plus d'une semaine : un seul enregistrement (ex. « Contrat d'affrètement
  T3 ») peut porter **plusieurs échéances** (dates et montants différents),
  chacune avec son propre statut (prévu / réalisé / annulé). Classées par
  activité, hors exploitation ou charge de structure, comme le reste de
  l'application.

---

## 6. Brouillards de caisse et des banques

Deux journaux chronologiques imprimables (`Imprimer` utilise l'aperçu
d'impression du navigateur ; `Exporter CSV` télécharge un fichier tableur) :

- **Brouillard de caisse** — mouvements du compte Caisse, solde progressif.
- **Brouillard des banques** — même principe pour chaque compte bancaire ou
  mobile money, sélectionnable individuellement.

Chaque brouillard affiche le solde d'ouverture de la période, le détail
Débit/Crédit ligne par ligne avec le solde après chaque opération, et les
totaux de clôture.

---

## 7. Développement local

```bash
npm install
cp .env.example .env
# renseignez VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans .env
npm run dev
```

Disponible sur `http://localhost:5173`.

---

## 8. Version bureau Windows (.exe)

```bash
npm install
npm run dist:win
```

Produit `Minyam Treso App Setup x.x.x.exe` dans `release/` — un installateur
NSIS classique (raccourci Bureau, menu Démarrer, icône GULFCAM).

> Cette étape nécessite Node.js et une connexion internet (téléchargement
> d'Electron la première fois). Une fois l'installateur généré, il s'installe
> sur d'autres postes sans connexion — seul l'usage courant a besoin
> d'internet, pour Supabase.

Tester sans construire l'installateur :
```bash
npm run build
npm run electron
```

---

## 9. Déploiement web (alternative à la version bureau)

### Vercel
Importez le dépôt, framework **Vite**, ajoutez les deux variables
d'environnement Supabase, déployez.

### Netlify
Build command `npm run build`, publish directory `dist`, mêmes variables
d'environnement.

---

## 10. Structure du projet

```
src/
  assets/logo-gulfcam.png
  context/AuthContext.jsx       → session, profil, rôle
  components/
    RouteProtegee.jsx
    Mise.jsx                    → barre latérale (logo + navigation)
    BadgeRole.jsx                → badges rôle et activité
    Brouillard.jsx               → composant partagé caisse/banques
  pages/
    Connexion.jsx
    TableauDeBord.jsx
    Comptes.jsx
    Transactions.jsx
    Previsions.jsx               → court terme (jour/semaine)
    PrevisionsLongTerme.jsx      → long terme, à échéances
    BrouillardCaisse.jsx
    BrouillardBanques.jsx
    Categories.jsx                → gestion des catégories (admin)
    AdminUtilisateurs.jsx        → gestion des rôles (admin)
electron/main.js                 → fenêtre bureau Windows
build/icon.ico, icon.png         → icône GULFCAM (app + installateur)
sql/schema.sql                   → tables, catégories, sécurité (RLS)
sql/migration_role_saisie.sql    → migration : rôle "Saisie"
INSTALLATION.bat, LANCER.bat     → installation guidée (Windows)
COMPILER_POUR_WEB.bat            → compilation pour hébergement web (Netlify)
```

---

## 11. Évolutions possibles

- Export PDF des brouillards et du tableau de bord
- Rapprochement bancaire
- Graphiques d'évolution de trésorerie par activité
- Historique d'audit (qui a modifié quoi, et quand)
- Notifications sur les échéances long terme arrivant à expiration
