import { useEffect, useMemo, useState, useRef, Fragment } from 'react'
import {
  LineChart, Line, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, debutDuMois, aujourdHui, semaineDe, formaterDate, formaterDateCourte, exporterCsv, exporterExcel, exporterCapturePDF, exporterElementPDF, dateEnChaine } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'
import logo from '../assets/logo-gulfcam.png'
import { photoPourNom } from '../lib/avatars'

const COULEUR_EXPLOITATION = '#156C3A'
const COULEUR_HORS_EXPLOITATION = '#F2B705'
const COULEUR_STRUCTURE = '#454A6B'
const COULEUR_NON_CATEGORISE = '#B7B2A3'
const ABREV_MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']
const LIBELLES_ACTIVITE = { exploitation: 'Exploitation', hors_exploitation: 'Hors exploitation', structure: 'Charges de structure', non_categorise: 'Non catégorisé' }
const ORDRE_ACTIVITE = ['exploitation', 'structure', 'hors_exploitation', 'non_categorise']

// Statut d'une prévision — affiché en petite pastille dans le détail par
// banque des tableaux "Prévisions du jour / de la semaine".
const LIBELLES_STATUT_PREVISION = { prevu: 'Prévu', depose: 'Déposé', realise: 'Réalisé', annule: 'Annulé' }
const COULEURS_STATUT_PREVISION = {
  prevu: { couleur: 'var(--encre-doux)', fond: '#EEF0EE' },
  depose: { couleur: '#2A6A96', fond: '#E7F1FA' },
  realise: { couleur: 'var(--succes)', fond: 'var(--succes-fond)' },
  annule: { couleur: 'var(--danger)', fond: 'var(--danger-fond)' }
}
function PastilleStatut({ statut }) {
  const s = COULEURS_STATUT_PREVISION[statut] || COULEURS_STATUT_PREVISION.prevu
  return (
    <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 600, color: s.couleur, background: s.fond, whiteSpace: 'nowrap' }}>
      {LIBELLES_STATUT_PREVISION[statut] || statut}
    </span>
  )
}

export default function TableauDeBord() {
  const { profile } = useAuth()
  const [comptes, setComptes] = useState([])
  const [comptesTous, setComptesTous] = useState([])
  const [transactions, setTransactions] = useState([])
  const [previsions, setPrevisions] = useState([])
  const [echeancesLT, setEcheancesLT] = useState([])
  const [chargement, setChargement] = useState(true)
  const [periodeDebut, setPeriodeDebut] = useState(debutDuMois())
  const [exercice, setExercice] = useState(new Date().getFullYear())
  const [comptesEtendusJour, setComptesEtendusJour] = useState(new Set())
  const [comptesEtendusSemaine, setComptesEtendusSemaine] = useState(new Set())

  // Références DOM des sections exportables en PDF — capturées telles
  // qu'affichées à l'écran (mêmes polices, couleurs, fonds), pour un export
  // visuellement identique à l'application.
  const refEntete = useRef(null)
  const refSituation = useRef(null)
  const refJour = useRef(null)
  const refSemaine = useRef(null)
  const refPrevisions = useRef(null)
  const refCategorie = useRef(null)
  const refSynthese = useRef(null)
  const refEcheances = useRef(null)

  // Par défaut, tous les comptes sont dépliés — cliquer sur une banque la
  // replie (l'ajoute à l'ensemble des comptes repliés).
  const basculerCompte = (setEtendus, compteId) => {
    setEtendus((prec) => {
      const suivant = new Set(prec)
      if (suivant.has(compteId)) suivant.delete(compteId); else suivant.add(compteId)
      return suivant
    })
  }

  const auj = aujourdHui()
  const { debut: semaineDebut, fin: semaineFin } = semaineDe(new Date())

  // Charge (ou recharge) toutes les données du tableau de bord. Isolé dans
  // sa propre fonction pour pouvoir être rappelé automatiquement, pas
  // seulement au premier montage — sinon les soldes du jour restent figés
  // sur ce qu'ils étaient à l'ouverture de la page si l'utilisateur saisit
  // de nouvelles opérations ailleurs (autre onglet, page Transactions...)
  // sans quitter/rouvrir le tableau de bord.
  const charger = async (affecterChargement = true) => {
    if (affecterChargement) setChargement(true)
    const [{ data: c }, { data: cTous }, { data: t }, { data: p }, { data: e }] = await Promise.all([
      supabase.from('comptes').select('*').eq('actif', true).order('ordre').order('nom'),
      // Comptes désactivés inclus — sert uniquement à repérer les
      // transactions rattachées à un compte qui n'est plus actif (cf.
      // transactionsExclues ci-dessous).
      supabase.from('comptes').select('id, nom, actif'),
      // .select() seul plafonne à 1000 lignes côté Supabase : au-delà, des
      // transactions entières (donc leur impact sur le solde) disparaissent
      // silencieusement du calcul sans jamais remonter d'erreur. recupererTout
      // paginate pour ramener la table en entier, quelle que soit sa taille.
      recupererTout(() => supabase.from('transactions').select('id, compte_id, date_operation, libelle, sens, montant, categories(nom, type_activite)')),
      // On récupère ici TOUTES les prévisions (quel que soit leur statut),
      // pour pouvoir afficher la colonne Statut dans le détail par banque.
      // Les totaux/KPI, eux, ne comptent que les prévisions encore
      // "Prévu" (cf. plus bas) afin de ne pas compter deux fois une
      // opération déjà réalisée (déjà comptée via les transactions).
      recupererTout(() => supabase.from('previsions').select('id, compte_id, date_prevue, libelle, sens, montant, statut, categories(nom, type_activite)')),
      recupererTout(() => supabase.from('echeances_long_terme').select('id, date_echeance, montant, statut, previsions_long_terme(libelle, sens, categories(nom, type_activite))').eq('statut', 'prevu'))
    ])
    setComptes(c || [])
    setComptesTous(cTous || [])
    setTransactions(t || [])
    setPrevisions(p || [])
    setEcheancesLT(e || [])
    setChargement(false)
  }

  useEffect(() => {
    charger()

    // Recharge automatiquement dès que l'utilisateur revient sur cet
    // onglet/cette fenêtre (ex. après avoir saisi une opération dans un
    // autre onglet), sans attendre un rechargement manuel de la page.
    const surRetourFocus = () => { if (document.visibilityState === 'visible') charger(false) }
    document.addEventListener('visibilitychange', surRetourFocus)
    window.addEventListener('focus', surRetourFocus)
    return () => {
      document.removeEventListener('visibilitychange', surRetourFocus)
      window.removeEventListener('focus', surRetourFocus)
    }
  }, [])

  const lignes = useMemo(() => {
    return comptes.map((compte) => {
      const txCompte = transactions.filter((t) => t.compte_id === compte.id)
      const prevCompte = previsions.filter((p) => p.compte_id === compte.id)

      let soldeOuverture = Number(compte.solde_initial)
      txCompte.forEach((t) => {
        if (t.date_operation < periodeDebut) soldeOuverture += t.sens === 'encaissement' ? Number(t.montant) : -Number(t.montant)
      })

      let debitPeriode = 0, creditPeriode = 0
      txCompte.forEach((t) => {
        if (t.date_operation >= periodeDebut && t.date_operation <= auj) {
          if (t.sens === 'decaissement') debitPeriode += Number(t.montant)
          else creditPeriode += Number(t.montant)
        }
      })
      const soldeReelJour = soldeOuverture + creditPeriode - debitPeriode

      // Les totaux/KPI ne comptent que les prévisions encore ouvertes
      // ("Prévu") : une prévision "Réalisée" est déjà comptée dans le solde
      // réel via les transactions, et une "Annulée" ne doit jamais compter.
      let previsionEncaisseJour = 0, previsionDecaisseJour = 0
      prevCompte.forEach((p) => {
        if (p.statut === 'prevu' && p.date_prevue === auj) {
          if (p.sens === 'encaissement') previsionEncaisseJour += Number(p.montant)
          else previsionDecaisseJour += Number(p.montant)
        }
      })
      const soldeTheorique = soldeReelJour + previsionEncaisseJour - previsionDecaisseJour

      // previsionSemaine* représente les prévisions de la semaine À PARTIR
      // DE DEMAIN (aujourd'hui en est exclu partout : ces montants ne
      // doivent jamais redoubler les lignes déjà visibles dans "Prévisions
      // du jour"). Le solde théorique de fin de semaine s'obtient donc en
      // ajoutant ces mouvements "hors aujourd'hui" par-dessus le solde
      // théorique du jour (qui, lui, inclut déjà les mouvements attendus
      // aujourd'hui) — la projection de fin de semaine reste ainsi correcte
      // (aujourd'hui + reste de la semaine) tout en gardant des colonnes
      // Enc./Déc. "semaine" qui ne comptent que demain et après.
      let previsionSemaineEncaisse = 0, previsionSemaineDecaisse = 0
      prevCompte.forEach((p) => {
        if (p.statut === 'prevu' && p.date_prevue > auj && p.date_prevue <= semaineFin) {
          if (p.sens === 'encaissement') previsionSemaineEncaisse += Number(p.montant)
          else previsionSemaineDecaisse += Number(p.montant)
        }
      })
      const soldeTheoriqueSemaine = soldeTheorique + previsionSemaineEncaisse - previsionSemaineDecaisse

      return {
        compte, soldeOuverture, debitPeriode, creditPeriode, soldeReelJour,
        previsionEncaisseJour, previsionDecaisseJour, soldeTheorique,
        previsionSemaineEncaisse, previsionSemaineDecaisse, soldeTheoriqueSemaine
      }
    })
  }, [comptes, transactions, previsions, periodeDebut, auj, semaineDebut, semaineFin])

  const previsionsNonAffectees = useMemo(() => previsions.filter((p) => !p.compte_id), [previsions])

  // Audit : une transaction dont le compte est désactivé (ou introuvable)
  // n'apparaît dans AUCUNE ligne par compte ci-dessus (lignes = comptes
  // ACTIFS .map(...)), donc ne touche ni soldeReelJour ni les totaux —
  // silencieusement, sans aucune erreur. C'est la cause la plus probable de
  // saisies "sans effet" sur le solde du jour : la transaction existe bien
  // en base, mais son compte n'est plus dans la liste des comptes actifs.
  const transactionsExclues = useMemo(() => {
    const comptesActifsIds = new Set(comptes.map((c) => c.id))
    return transactions
      .filter((t) => !comptesActifsIds.has(t.compte_id))
      .map((t) => {
        const compteConnu = comptesTous.find((c) => c.id === t.compte_id)
        return {
          ...t,
          raison: !t.compte_id ? 'Aucun compte renseigné' : compteConnu ? `Compte désactivé : ${compteConnu.nom}` : 'Compte introuvable (supprimé ?)'
        }
      })
      .sort((a, b) => b.date_operation.localeCompare(a.date_operation))
  }, [transactions, comptes, comptesTous])

  const totaux = useMemo(() => {
    const base = lignes.reduce((acc, l) => ({
      soldeOuverture: acc.soldeOuverture + l.soldeOuverture,
      debitPeriode: acc.debitPeriode + l.debitPeriode,
      creditPeriode: acc.creditPeriode + l.creditPeriode,
      soldeReelJour: acc.soldeReelJour + l.soldeReelJour,
      previsionEncaisseJour: acc.previsionEncaisseJour + l.previsionEncaisseJour,
      previsionDecaisseJour: acc.previsionDecaisseJour + l.previsionDecaisseJour,
      soldeTheorique: acc.soldeTheorique + l.soldeTheorique,
      previsionSemaineEncaisse: acc.previsionSemaineEncaisse + l.previsionSemaineEncaisse,
      previsionSemaineDecaisse: acc.previsionSemaineDecaisse + l.previsionSemaineDecaisse
    }), { soldeOuverture: 0, debitPeriode: 0, creditPeriode: 0, soldeReelJour: 0, previsionEncaisseJour: 0, previsionDecaisseJour: 0, soldeTheorique: 0, previsionSemaineEncaisse: 0, previsionSemaineDecaisse: 0 })

    previsionsNonAffectees.filter((p) => p.statut === 'prevu').forEach((p) => {
      if (p.date_prevue === auj) {
        if (p.sens === 'encaissement') { base.previsionEncaisseJour += Number(p.montant); base.soldeTheorique += Number(p.montant) }
        else { base.previsionDecaisseJour += Number(p.montant); base.soldeTheorique -= Number(p.montant) }
      }
      if (p.date_prevue > auj && p.date_prevue <= semaineFin) {
        if (p.sens === 'encaissement') base.previsionSemaineEncaisse += Number(p.montant)
        else base.previsionSemaineDecaisse += Number(p.montant)
      }
    })
    base.soldeTheoriqueSemaine = base.soldeTheorique + base.previsionSemaineEncaisse - base.previsionSemaineDecaisse
    return base
  }, [lignes, previsionsNonAffectees, auj, semaineFin])

  const comptesEnAlerte = useMemo(() => lignes.filter((l) => l.soldeReelJour < 0 && l.compte.type_compte !== 'caisse'), [lignes])

  const repartitionActivite = useMemo(() => {
    const res = { exploitation: 0, hors_exploitation: 0, structure: 0, non_categorise: 0 }
    transactions.forEach((t) => {
      if (t.date_operation < periodeDebut || t.date_operation > auj) return
      const cle = t.categories?.type_activite || 'non_categorise'
      const signe = t.sens === 'encaissement' ? 1 : -1
      res[cle] += signe * Number(t.montant)
    })
    return res
  }, [transactions, periodeDebut, auj])

  const donneesDonut = useMemo(() => {
    const couleurs = { exploitation: COULEUR_EXPLOITATION, hors_exploitation: COULEUR_HORS_EXPLOITATION, structure: COULEUR_STRUCTURE, non_categorise: COULEUR_NON_CATEGORISE }
    return Object.entries(repartitionActivite)
      .filter(([, v]) => v !== 0)
      .map(([cle, v]) => ({ nom: LIBELLES_ACTIVITE[cle], valeur: Math.abs(v), sens: v >= 0 ? 'positif' : 'négatif', couleur: couleurs[cle] }))
  }, [repartitionActivite])

  const evolutionCumulee = useMemo(() => {
    const mouvementsParJour = {}
    transactions.forEach((t) => {
      if (t.date_operation < periodeDebut || t.date_operation > auj) return
      const signe = t.sens === 'encaissement' ? 1 : -1
      mouvementsParJour[t.date_operation] = (mouvementsParJour[t.date_operation] || 0) + signe * Number(t.montant)
    })
    let cumul = totaux.soldeOuverture
    const jours = Object.keys(mouvementsParJour).sort()
    const points = [{ date: formaterDateCourte(periodeDebut), solde: Math.round(cumul) }]
    jours.forEach((j) => {
      cumul += mouvementsParJour[j]
      points.push({ date: formaterDateCourte(j), solde: Math.round(cumul) })
    })
    return points
  }, [transactions, periodeDebut, auj, totaux.soldeOuverture])

  const parCategorieDetail = useMemo(() => {
    const parCategorie = {}
    transactions.forEach((t) => {
      if (t.date_operation < periodeDebut || t.date_operation > auj) return
      const nom = t.categories?.nom || 'Non catégorisé'
      const type = t.categories?.type_activite || 'non_categorise'
      if (!parCategorie[nom]) parCategorie[nom] = { nom, type, encaissements: 0, decaissements: 0 }
      if (t.sens === 'encaissement') parCategorie[nom].encaissements += Number(t.montant)
      else parCategorie[nom].decaissements += Number(t.montant)
    })
    return Object.values(parCategorie).sort((a, b) => (b.encaissements + b.decaissements) - (a.encaissements + a.decaissements))
  }, [transactions, periodeDebut, auj])

  // Récapitulatif des encaissements et décaissements groupés par activité
  // (Exploitation, Charges de structure, Hors exploitation, Non catégorisé),
  // avec le détail par catégorie et un sous-total pour chaque groupe.
  const groupesActivite = useMemo(() => {
    const parType = {}
    parCategorieDetail.forEach((c) => {
      if (!parType[c.type]) parType[c.type] = []
      parType[c.type].push(c)
    })
    return ORDRE_ACTIVITE
      .filter((type) => parType[type]?.length > 0)
      .map((type, index) => {
        const categories = parType[type]
        return {
          type, numero: index + 1, label: LIBELLES_ACTIVITE[type] || type, categories,
          totalEnc: categories.reduce((s, c) => s + c.encaissements, 0),
          totalDec: categories.reduce((s, c) => s + c.decaissements, 0)
        }
      })
  }, [parCategorieDetail])

  // Synthèse annuelle (cascade mensuelle) des encaissements et décaissements,
  // tous comptes confondus, pour l'exercice choisi.
  const synthese = useMemo(() => {
    const debutExercice = `${exercice}-01-01`
    let soldeCourant = comptes.reduce((s, c) => s + Number(c.solde_initial), 0)
    transactions.forEach((t) => {
      if (t.date_operation < debutExercice) soldeCourant += t.sens === 'encaissement' ? Number(t.montant) : -Number(t.montant)
    })
    const soldeOuvertureAnnee = soldeCourant

    const encParMois = Array(12).fill(0)
    const decParMois = Array(12).fill(0)
    transactions.forEach((t) => {
      if (!t.date_operation.startsWith(String(exercice))) return
      const m = Number(t.date_operation.slice(5, 7)) - 1
      if (t.sens === 'encaissement') encParMois[m] += Number(t.montant)
      else decParMois[m] += Number(t.montant)
    })

    let courant = soldeOuvertureAnnee
    const mois = ABREV_MOIS.map((label, i) => {
      const ouverture = courant
      const fermeture = ouverture + encParMois[i] - decParMois[i]
      courant = fermeture
      return { label, ouverture, encaissements: encParMois[i], decaissements: decParMois[i], fermeture }
    })

    return {
      soldeOuvertureAnnee,
      mois,
      totalEncaissements: encParMois.reduce((s, v) => s + v, 0),
      totalDecaissements: decParMois.reduce((s, v) => s + v, 0),
      soldeFermetureAnnee: mois[11].fermeture
    }
  }, [comptes, transactions, exercice])

  const exercicesDisponibles = useMemo(() => {
    const annees = new Set(transactions.map((t) => Number(t.date_operation.slice(0, 4))))
    annees.add(new Date().getFullYear())
    return Array.from(annees).sort((a, b) => b - a)
  }, [transactions])

  const prochainesEcheances = useMemo(() => {
    const dans30j = new Date(); dans30j.setDate(dans30j.getDate() + 30)
    const limite = dateEnChaine(dans30j)

    const depuisCourt = previsions
      .filter((p) => p.date_prevue >= auj && p.date_prevue <= limite)
      .map((p) => ({ date: p.date_prevue, libelle: p.libelle, sens: p.sens, montant: Number(p.montant), categorie: p.categories?.nom, source: 'Court terme' }))

    const depuisLong = echeancesLT
      .filter((e) => e.date_echeance >= auj && e.date_echeance <= limite)
      .map((e) => ({ date: e.date_echeance, libelle: e.previsions_long_terme?.libelle, sens: e.previsions_long_terme?.sens, montant: Number(e.montant), categorie: e.previsions_long_terme?.categories?.nom, source: 'Long terme' }))

    return [...depuisCourt, ...depuisLong].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8)
  }, [previsions, echeancesLT, auj])

  if (chargement) return <div style={{ color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement du tableau de bord…</div>

  const colonnes = [
    { cle: 'soldeOuverture', label: "Solde d'ouverture", court: 'Ouv.' },
    { cle: 'debitPeriode', label: 'Débit période', court: 'Débit', couleur: 'var(--danger)' },
    { cle: 'creditPeriode', label: 'Crédit période', court: 'Crédit', couleur: 'var(--succes)' },
    { cle: 'soldeReelJour', label: 'Solde réel du jour', court: 'Sold. jour', gras: true },
    { cle: 'previsionEncaisseJour', label: 'Prév. encaiss. jour', court: 'Enc. j.', couleur: 'var(--succes)' },
    { cle: 'previsionDecaisseJour', label: 'Prév. décaiss. jour', court: 'Déc. j.', couleur: 'var(--danger)' },
    { cle: 'soldeTheorique', label: 'Solde théorique fin de jour', court: 'Théo. j.', gras: true },
    { cle: 'previsionSemaineEncaisse', label: 'Prév. encaiss. semaine', court: 'Enc. sem.', couleur: 'var(--succes)' },
    { cle: 'previsionSemaineDecaisse', label: 'Prév. décaiss. semaine', court: 'Déc. sem.', couleur: 'var(--danger)' },
    { cle: 'soldeTheoriqueSemaine', label: 'Solde théorique fin de semaine', court: 'Théo. sem.', gras: true }
  ]

  const entetesSituation = ['Compte', ...colonnes.map((c) => c.label)]
  const lignesSituation = lignes.map((l) => [l.compte.nom, ...colonnes.map((c) => l[c.cle])])
  lignesSituation.push(['Total', ...colonnes.map((c) => totaux[c.cle])])

  const entetesJour = ['Compte', 'Encaissements', 'Décaissements', 'Solde net', 'Statut']
  const lignesJour = []
  lignes.filter((l) => l.previsionEncaisseJour !== 0 || l.previsionDecaisseJour !== 0).forEach((l) => {
    lignesJour.push([l.compte.nom, l.previsionEncaisseJour, l.previsionDecaisseJour, l.previsionEncaisseJour - l.previsionDecaisseJour, ''])
    previsions.filter((p) => p.compte_id === l.compte.id && p.date_prevue === auj).forEach((p) => {
      lignesJour.push([
        '   ' + (p.libelle || p.categories?.nom || '(sans libellé)'),
        p.sens === 'encaissement' ? p.montant : '',
        p.sens === 'decaissement' ? p.montant : '',
        '',
        LIBELLES_STATUT_PREVISION[p.statut] || p.statut
      ])
    })
  })
  lignesJour.push(['Total', totaux.previsionEncaisseJour, totaux.previsionDecaisseJour, totaux.previsionEncaisseJour - totaux.previsionDecaisseJour, ''])

  const entetesSemaine = ['Compte', 'Encaissements', 'Décaissements', 'Solde net', 'Statut']
  const lignesSemaine = []
  lignes.filter((l) => l.previsionSemaineEncaisse !== 0 || l.previsionSemaineDecaisse !== 0).forEach((l) => {
    lignesSemaine.push([l.compte.nom, l.previsionSemaineEncaisse, l.previsionSemaineDecaisse, l.previsionSemaineEncaisse - l.previsionSemaineDecaisse, ''])
    previsions
      // Aujourd'hui exclu : ces prévisions apparaissent déjà dans le
      // tableau "Prévisions du jour" juste au-dessus.
      .filter((p) => p.compte_id === l.compte.id && p.date_prevue > auj && p.date_prevue <= semaineFin)
      .sort((a, b) => a.date_prevue.localeCompare(b.date_prevue))
      .forEach((p) => {
        lignesSemaine.push([
          `   ${formaterDateCourte(p.date_prevue)} — ${p.libelle || p.categories?.nom || '(sans libellé)'}`,
          p.sens === 'encaissement' ? p.montant : '',
          p.sens === 'decaissement' ? p.montant : '',
          '',
          LIBELLES_STATUT_PREVISION[p.statut] || p.statut
        ])
      })
  })
  lignesSemaine.push(['Total', totaux.previsionSemaineEncaisse, totaux.previsionSemaineDecaisse, totaux.previsionSemaineEncaisse - totaux.previsionSemaineDecaisse, ''])

  // Export "par catégorie" : version à plat (une ligne par catégorie), comme
  // dans l'export global — le tableau à l'écran, lui, regroupe par activité.
  const entetesCategorie = ['Catégorie', 'Activité', 'Encaissements', 'Décaissements', 'Solde net']
  const lignesCategorie = parCategorieDetail.map((c) => [c.nom, LIBELLES_ACTIVITE[c.type] || c.type, c.encaissements, c.decaissements, c.encaissements - c.decaissements])
  lignesCategorie.push([
    'Total', '',
    parCategorieDetail.reduce((s, c) => s + c.encaissements, 0),
    parCategorieDetail.reduce((s, c) => s + c.decaissements, 0),
    parCategorieDetail.reduce((s, c) => s + c.encaissements - c.decaissements, 0)
  ])

  // Export du tableau "par activité" tel qu'affiché à l'écran (groupé, avec
  // sous-totaux) — utilisé par le bouton d'export individuel de ce tableau.
  const entetesGroupesActivite = ['Rubrique / sous-rubrique', 'Encaissements', 'Décaissements', 'Solde net']
  const lignesGroupesActivite = []
  groupesActivite.forEach((g) => {
    lignesGroupesActivite.push([`${g.numero} — ${g.label}`, '', '', ''])
    g.categories.forEach((c) => lignesGroupesActivite.push([c.nom, c.encaissements, c.decaissements, c.encaissements - c.decaissements]))
    lignesGroupesActivite.push([`Sous-total ${g.label}`, g.totalEnc, g.totalDec, g.totalEnc - g.totalDec])
  })
  lignesGroupesActivite.push([
    'Total général',
    parCategorieDetail.reduce((s, c) => s + c.encaissements, 0),
    parCategorieDetail.reduce((s, c) => s + c.decaissements, 0),
    parCategorieDetail.reduce((s, c) => s + c.encaissements - c.decaissements, 0)
  ])

  // Export de la synthèse annuelle (cascade mensuelle).
  const entetesSynthese = [String(exercice), ...synthese.mois.map((m) => m.label), 'Année']
  const lignesSynthese = [
    ["Solde d'ouverture", ...synthese.mois.map((m) => m.ouverture), synthese.soldeOuvertureAnnee],
    ['Encaissements', ...synthese.mois.map((m) => m.encaissements), synthese.totalEncaissements],
    ['Décaissements', ...synthese.mois.map((m) => m.decaissements), synthese.totalDecaissements],
    ['Solde de fin de période', ...synthese.mois.map((m) => m.fermeture), synthese.soldeFermetureAnnee]
  ]

  // Export "Échéances à venir".
  const entetesEcheances = ['Date', 'Libellé', 'Catégorie / source', 'Encaissements', 'Décaissements']
  const lignesEcheances = prochainesEcheances.map((e) => [
    formaterDateCourte(e.date),
    e.libelle || 'Sans libellé',
    `${e.categorie || 'Non catégorisé'} · ${e.source}`,
    e.sens === 'encaissement' ? e.montant : 0,
    e.sens === 'decaissement' ? e.montant : 0
  ])
  lignesEcheances.push([
    'Total', '', '',
    prochainesEcheances.filter((e) => e.sens === 'encaissement').reduce((s, e) => s + Number(e.montant), 0),
    prochainesEcheances.filter((e) => e.sens === 'decaissement').reduce((s, e) => s + Number(e.montant), 0)
  ])

  const exporterCsvHandler = () => exporterCsv(`tableau_de_bord_${auj}.csv`, entetesSituation, lignesSituation)

  const exporterExcelHandler = () => exporterExcel(`tableau_de_bord_${auj}.xlsx`, [
    { nom: 'Situation par compte', entetes: entetesSituation, lignes: lignesSituation },
    { nom: 'Prévisions du jour', entetes: entetesJour, lignes: lignesJour },
    { nom: 'Prévisions de la semaine', entetes: entetesSemaine, lignes: lignesSemaine },
    { nom: 'Par catégorie', entetes: entetesCategorie, lignes: lignesCategorie }
  ])

  // Export PDF global — capture les sections telles qu'elles s'affichent
  // réellement à l'écran (mêmes polices, couleurs, fonds), pour un rendu
  // identique à l'application plutôt qu'une reconstruction approximative.
  // L'entête de cartes et la Situation de trésorerie par compte sont
  // capturées ensemble sur une seule page, sous le titre "Situation de
  // trésorerie de synthèse" ; Prévisions du jour et Prévisions de la semaine
  // partagent elles aussi une seule page (le conteneur des deux, déjà
  // côte à côte à l'écran, est capturé en un seul bloc) ; les deux sections
  // restantes occupent chacune leur propre page, entière.
  const exporterPdfHandler = () => exporterCapturePDF(`tableau_de_bord_${auj}.pdf`, [
    { titre: 'Situation de trésorerie de synthèse', elements: [refEntete.current, refSituation.current] },
    { titre: 'Prévisions du jour et de la semaine — par banque', elements: [refPrevisions.current] },
    { titre: 'Encaissements et décaissements par catégorie', elements: [refCategorie.current] },
    { titre: 'Échéances à venir', elements: [refEcheances.current] }
  ])

  return (
    <div>
      <div className="entete-impression" style={{ display: 'none' }}>
        <img src={logo} alt="GULFCAM" style={{ width: 40, height: 40, objectFit: 'contain' }} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 16 }}>Gulfcam Tréso App — GULFCAM SAS</div>
          <div style={{ fontSize: 12, color: '#555' }}>Tableau de bord de trésorerie — édité le {formaterDate(auj)}</div>
        </div>
      </div>

      <Entete profile={profile} />

      {comptesEnAlerte.length > 0 && (
        <div className="alerte-clignotante" style={{ background: 'var(--danger-fond)', border: '1px solid #F0C4C0', color: 'var(--danger)', borderRadius: 10, padding: '12px 18px', margin: '18px 0', fontSize: 13.5, fontWeight: 600 }}>
          ⚠ {comptesEnAlerte.length} compte(s) en solde négatif aujourd'hui : {comptesEnAlerte.map((l) => l.compte.nom).join(', ')}
        </div>
      )}

      <div ref={refEntete} style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 8, margin: '10px 0' }}>
        <CarteChiffre titre="Solde réel — aujourd'hui" valeur={totaux.soldeReelJour} fond="var(--marque-rouge)" />
        <CarteChiffre titre="Prév. encaissements du jour" valeur={totaux.previsionEncaisseJour} fond="var(--marque-vert-profond)" signe="+" />
        <CarteChiffre titre="Prév. décaissements du jour" valeur={totaux.previsionDecaisseJour} fond="var(--marque-vert-profond)" signe="−" />
        <CarteChiffre titre="Solde théorique fin de jour" valeur={totaux.soldeTheorique} fond="var(--marque-rouge)" />
        <CarteChiffre titre="Prév. encaissements de la semaine" valeur={totaux.previsionSemaineEncaisse} fond="var(--marque-vert-profond)" signe="+" />
        <CarteChiffre titre="Prév. décaissements de la semaine" valeur={totaux.previsionSemaineDecaisse} fond="var(--marque-vert-profond)" signe="−" />
        <CarteChiffre titre="Solde théorique fin de semaine" valeur={totaux.soldeTheoriqueSemaine} fond="var(--marque-rouge)" />
      </div>

      <div className="carte no-print" style={{ padding: '14px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 12 }}>
        <label style={{ margin: 0 }}>Période depuis le</label>
        <input type="date" value={periodeDebut} onChange={(e) => setPeriodeDebut(e.target.value)} style={{ width: 170 }} />
        <span style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>
          Situation au {formaterDate(auj)} · Semaine du {formaterDate(semaineDebut)} au {formaterDate(semaineFin)}
        </span>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <button onClick={() => charger()} className="btn btn-fantome" title="Recharger les derniers chiffres">⟳ Actualiser</button>
          <button onClick={exporterPdfHandler} className="btn btn-fantome">Exporter PDF</button>
          <button onClick={exporterExcelHandler} className="btn btn-fantome">Exporter Excel</button>
          <button onClick={exporterCsvHandler} className="btn btn-fantome">Exporter CSV</button>
          <button onClick={() => window.print()} className="btn btn-primaire">
            🖶 Imprimer
          </button>
        </div>
      </div>

      {transactionsExclues.length > 0 && (
        <div className="carte no-print" style={{ padding: 16, marginBottom: 20, border: '1px solid #E8A6A0', background: 'var(--danger-fond)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 16 }}>⚠</span>
            <div style={{ fontWeight: 700, color: 'var(--danger)', fontSize: 14 }}>
              {transactionsExclues.length} transaction(s) non comptabilisée(s) dans les soldes
            </div>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 10 }}>
            Ces saisies existent bien en base mais leur compte est désactivé (ou introuvable) : elles n'apparaissent dans aucune ligne par compte et ne modifient donc ni le solde du jour ni les totaux. Réactive le compte concerné dans « Comptes », ou corrige le compte de la transaction, pour qu'elles soient prises en compte.
          </div>
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Date</th>
                  <th style={{ color: 'white' }}>Libellé</th>
                  <th style={{ color: 'white' }}>Motif</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Montant</th>
                </tr>
              </thead>
              <tbody>
                {transactionsExclues.map((t) => (
                  <tr key={t.id}>
                    <td>{formaterDate(t.date_operation)}</td>
                    <td>{t.libelle}</td>
                    <td style={{ color: 'var(--danger)', fontSize: 12.5 }}>{t.raison}</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: t.sens === 'encaissement' ? 'var(--succes)' : 'var(--danger)' }}>
                      {t.sens === 'encaissement' ? '+' : '−'}{formaterMontant(t.montant)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="page-impression" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 10, marginBottom: 10 }}>
        <div className="carte" style={{ padding: 12 }}>
          <h3 style={{ fontSize: 15, marginBottom: 4 }}>Évolution de la trésorerie</h3>
          <div style={{ fontSize: 12, color: 'var(--encre-doux)', marginBottom: 10 }}>Solde cumulé de tous les comptes depuis le {formaterDate(periodeDebut)}</div>
          <ResponsiveContainer width="100%" height={190}>
            <LineChart data={evolutionCumulee}>
              <CartesianGrid stroke="#EFEEE8" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 11.5, fill: '#8B948E' }} axisLine={{ stroke: '#E4E1D8' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#8B948E' }} axisLine={false} tickLine={false} width={70}
                tickFormatter={(v) => new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(v)} />
              <Tooltip formatter={(v) => formaterMontant(v)} contentStyle={{ borderRadius: 8, border: '1px solid #E4E1D8', fontSize: 13 }} />
              <Line type="monotone" dataKey="solde" stroke="#E11C40" strokeWidth={2.5} dot={{ r: 3, fill: '#E11C40' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="carte" style={{ padding: 12 }}>
          <h3 style={{ fontSize: 15, marginBottom: 4 }}>Répartition par activité</h3>
          <div style={{ fontSize: 12, color: 'var(--encre-doux)', marginBottom: 10 }}>Flux net de la période</div>
          <ResponsiveContainer width="100%" height={140}>
            <PieChart>
              <Pie data={donneesDonut} dataKey="valeur" nameKey="nom" innerRadius={45} outerRadius={72} paddingAngle={3}>
                {donneesDonut.map((d, i) => <Cell key={i} fill={d.couleur} />)}
              </Pie>
              <Tooltip formatter={(v) => formaterMontant(v)} contentStyle={{ borderRadius: 8, border: '1px solid #E4E1D8', fontSize: 12.5 }} />
            </PieChart>
          </ResponsiveContainer>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
            {donneesDonut.map((d, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                <span style={{ width: 9, height: 9, borderRadius: 3, background: d.couleur, flexShrink: 0 }} />
                <span style={{ flex: 1, color: 'var(--encre-doux)' }}>{d.nom}</span>
                <span className="chiffre" style={{ fontWeight: 600, color: d.sens === 'positif' ? 'var(--succes)' : 'var(--danger)' }}>
                  {d.sens === 'positif' ? '+' : '−'}{formaterMontant(d.valeur)}
                </span>
              </div>
            ))}
            {donneesDonut.length === 0 && <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>Aucun mouvement sur la période.</div>}
          </div>
        </div>
      </div>

      <div ref={refSituation} className="carte page-impression" style={{ overflow: 'hidden', marginBottom: 10 }}>
        <div style={{ padding: '16px 20px 4px', display: 'flex', alignItems: 'center', gap: 10 }}>
          <h3 style={{ fontSize: 15 }}>Situation de trésorerie par compte</h3>
          <BoutonsExport
            titre="Situation de trésorerie par compte"
            entetes={entetesSituation}
            lignes={lignesSituation}
            elementRef={refSituation}
            nomBase={`situation_tresorerie_${auj}`}
          />
        </div>
        <div className="tableau-impression" style={{ overflowX: 'auto' }}>
          <table className="tableau-compact" style={{ width: '100%' }}>
            <thead>
              <tr style={{ background: 'var(--marque-vert-profond)' }}>
                <th style={{ position: 'sticky', left: 0, background: 'var(--marque-vert-profond)', color: 'white' }}>Compte</th>
                {colonnes.map((c) => <th key={c.cle} style={{ textAlign: 'right', whiteSpace: 'nowrap', color: 'white' }}>{c.court}</th>)}
              </tr>
            </thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l.compte.id} style={{ background: 'white' }}>
                  <td style={{ position: 'sticky', left: 0, background: 'white', fontWeight: 600, whiteSpace: 'nowrap', color: l.soldeReelJour < 0 ? 'var(--danger)' : 'inherit' }}>
                    {l.compte.nom}
                  </td>
                  {colonnes.map((c) => (
                    <td key={c.cle} className="chiffre" style={{ textAlign: 'right', fontWeight: c.gras ? 700 : 400, color: c.couleur }}>
                      {formaterMontant(l[c.cle])}
                    </td>
                  ))}
                </tr>
              ))}
              <tr style={{ background: 'var(--marque-jaune-fond)', fontWeight: 700 }}>
                <td style={{ position: 'sticky', left: 0, background: 'var(--marque-jaune-fond)' }}>Total</td>
                {colonnes.map((c) => (
                  <td key={c.cle} className="chiffre" style={{ textAlign: 'right', color: c.couleur, fontWeight: 700 }}>
                    {formaterMontant(totaux[c.cle])}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        {previsionsNonAffectees.length > 0 && (
          <div style={{ padding: '10px 20px', fontSize: 12, color: 'var(--encre-doux)', borderTop: '1px solid var(--bordure)' }}>
            {previsionsNonAffectees.length} prévision(s) sans compte spécifié sont incluses dans les totaux mais pas dans le détail par compte.
          </div>
        )}
      </div>

      <div ref={refPrevisions} className="previsions-banque-impression page-impression" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
        {/* ---- Détail des prévisions du jour, par banque ---- */}
        <div ref={refJour} className="carte" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px 4px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15 }}>Prévisions du jour — par banque</h3>
              <div style={{ fontSize: 12, color: 'var(--encre-doux)' }}>{formaterDate(auj)}</div>
            </div>
            <BoutonsExport
              titre="Prévisions du jour — par banque"
              entetes={entetesJour}
              lignes={lignesJour}
              elementRef={refJour}
              nomBase={`previsions_jour_${auj}`}
            />
          </div>
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table className="tableau-compact">
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Compte</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Encaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Décaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Solde net</th>
                  <th style={{ color: 'white' }}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => {
                  const net = l.previsionEncaisseJour - l.previsionDecaisseJour
                  if (l.previsionEncaisseJour === 0 && l.previsionDecaisseJour === 0) return null
                  const detailJour = previsions.filter((p) => p.compte_id === l.compte.id && p.date_prevue === auj)
                  const etendu = !comptesEtendusJour.has(l.compte.id)
                  return (
                    <Fragment key={l.compte.id}>
                      <tr onClick={() => basculerCompte(setComptesEtendusJour, l.compte.id)} style={{ cursor: 'pointer' }}>
                        <td style={{ fontWeight: 600 }}>
                          <span style={{ display: 'inline-block', width: 14, color: 'var(--encre-doux)', fontSize: 10 }}>{etendu ? '▾' : '▸'}</span>
                          {l.compte.nom}
                        </td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(l.previsionEncaisseJour)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(l.previsionDecaisseJour)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700, color: net >= 0 ? 'var(--succes)' : 'var(--danger)' }}>{formaterMontant(net)}</td>
                        <td></td>
                      </tr>
                      {detailJour.map((p) => (
                        <tr key={p.id} className={etendu ? '' : 'ligne-repliee'} style={{ background: '#FBFAF7' }}>
                          <td style={{ paddingLeft: 30, color: 'var(--encre-doux)', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                            {p.libelle || p.categories?.nom || '(sans libellé)'}
                            {p.categories?.nom && p.libelle && <span style={{ marginLeft: 6, color: '#B7B2A3' }}>· {p.categories.nom}</span>}
                          </td>
                          <td className="chiffre" style={{ textAlign: 'right', color: p.sens === 'encaissement' ? 'var(--succes)' : 'var(--encre-doux)' }}>
                            {p.sens === 'encaissement' ? formaterMontant(p.montant) : formaterMontant(0)}
                          </td>
                          <td className="chiffre" style={{ textAlign: 'right', color: p.sens === 'decaissement' ? 'var(--danger)' : 'var(--encre-doux)' }}>
                            {p.sens === 'decaissement' ? formaterMontant(p.montant) : formaterMontant(0)}
                          </td>
                          <td></td>
                          <td><PastilleStatut statut={p.statut} /></td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                })}
                {(() => {
                  const nonAffJour = previsionsNonAffectees.filter((p) => p.statut === 'prevu' && p.date_prevue === auj)
                  if (nonAffJour.length === 0) return null
                  const enc = nonAffJour.filter((p) => p.sens === 'encaissement').reduce((s, p) => s + Number(p.montant), 0)
                  const dec = nonAffJour.filter((p) => p.sens === 'decaissement').reduce((s, p) => s + Number(p.montant), 0)
                  return (
                    <tr>
                      <td style={{ fontStyle: 'italic', color: 'var(--encre-doux)' }}>Sans compte spécifié</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(enc)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(dec)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700 }}>{formaterMontant(enc - dec)}</td>
                      <td></td>
                      <td></td>
                    </tr>
                  )
                })()}
                {totaux.previsionEncaisseJour === 0 && totaux.previsionDecaisseJour === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 20 }}>Aucune prévision pour aujourd'hui.</td></tr>
                )}
              </tbody>
              {(totaux.previsionEncaisseJour !== 0 || totaux.previsionDecaisseJour !== 0) && (
                <tfoot>
                  <tr style={{ background: 'white', borderTop: '2px solid var(--encre)', fontWeight: 700 }}>
                    <td>Total</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)', fontWeight: 700 }}>{formaterMontant(totaux.previsionEncaisseJour)}</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 700 }}>{formaterMontant(totaux.previsionDecaisseJour)}</td>
                    <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700 }}>{formaterMontant(totaux.previsionEncaisseJour - totaux.previsionDecaisseJour)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>

        {/* ---- Prévisions de la semaine, par banque ---- */}
        <div ref={refSemaine} className="carte" style={{ overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px 4px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15 }}>Prévisions de la semaine — par banque</h3>
              <div style={{ fontSize: 12, color: 'var(--encre-doux)' }}>Du {formaterDate(semaineDebut)} au {formaterDate(semaineFin)}</div>
            </div>
            <BoutonsExport
              titre="Prévisions de la semaine — par banque"
              entetes={entetesSemaine}
              lignes={lignesSemaine}
              elementRef={refSemaine}
              nomBase={`previsions_semaine_${auj}`}
            />
          </div>
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table className="tableau-compact">
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Compte</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Encaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Décaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Solde net</th>
                  <th style={{ color: 'white' }}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {lignes.map((l) => {
                  const net = l.previsionSemaineEncaisse - l.previsionSemaineDecaisse
                  if (l.previsionSemaineEncaisse === 0 && l.previsionSemaineDecaisse === 0) return null
                  const detailSemaine = previsions
                    // Aujourd'hui exclu : déjà listé dans "Prévisions du jour" ci-dessus.
                    .filter((p) => p.compte_id === l.compte.id && p.date_prevue > auj && p.date_prevue <= semaineFin)
                    .sort((a, b) => a.date_prevue.localeCompare(b.date_prevue))
                  const etendu = !comptesEtendusSemaine.has(l.compte.id)
                  return (
                    <Fragment key={l.compte.id}>
                      <tr onClick={() => basculerCompte(setComptesEtendusSemaine, l.compte.id)} style={{ cursor: 'pointer' }}>
                        <td style={{ fontWeight: 600 }}>
                          <span style={{ display: 'inline-block', width: 14, color: 'var(--encre-doux)', fontSize: 10 }}>{etendu ? '▾' : '▸'}</span>
                          {l.compte.nom}
                        </td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(l.previsionSemaineEncaisse)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(l.previsionSemaineDecaisse)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700, color: net >= 0 ? 'var(--succes)' : 'var(--danger)' }}>{formaterMontant(net)}</td>
                        <td></td>
                      </tr>
                      {detailSemaine.map((p) => (
                        <tr key={p.id} className={etendu ? '' : 'ligne-repliee'} style={{ background: '#FBFAF7' }}>
                          <td style={{ paddingLeft: 30, color: 'var(--encre-doux)', whiteSpace: 'normal', wordBreak: 'break-word' }}>
                            <span style={{ color: '#B7B2A3', marginRight: 6 }}>{formaterDateCourte(p.date_prevue)}</span>
                            {p.libelle || p.categories?.nom || '(sans libellé)'}
                          </td>
                          <td className="chiffre" style={{ textAlign: 'right', color: p.sens === 'encaissement' ? 'var(--succes)' : 'var(--encre-doux)' }}>
                            {p.sens === 'encaissement' ? formaterMontant(p.montant) : formaterMontant(0)}
                          </td>
                          <td className="chiffre" style={{ textAlign: 'right', color: p.sens === 'decaissement' ? 'var(--danger)' : 'var(--encre-doux)' }}>
                            {p.sens === 'decaissement' ? formaterMontant(p.montant) : formaterMontant(0)}
                          </td>
                          <td></td>
                          <td><PastilleStatut statut={p.statut} /></td>
                        </tr>
                      ))}
                    </Fragment>
                  )
                })}
                {(() => {
                  const nonAffSemaine = previsionsNonAffectees.filter((p) => p.statut === 'prevu' && p.date_prevue > auj && p.date_prevue <= semaineFin)
                  if (nonAffSemaine.length === 0) return null
                  const enc = nonAffSemaine.filter((p) => p.sens === 'encaissement').reduce((s, p) => s + Number(p.montant), 0)
                  const dec = nonAffSemaine.filter((p) => p.sens === 'decaissement').reduce((s, p) => s + Number(p.montant), 0)
                  return (
                    <tr>
                      <td style={{ fontStyle: 'italic', color: 'var(--encre-doux)' }}>Sans compte spécifié</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(enc)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(dec)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700 }}>{formaterMontant(enc - dec)}</td>
                      <td></td>
                      <td></td>
                    </tr>
                  )
                })()}
                {totaux.previsionSemaineEncaisse === 0 && totaux.previsionSemaineDecaisse === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 20 }}>Aucune prévision pour le reste de la semaine.</td></tr>
                )}
              </tbody>
              {(totaux.previsionSemaineEncaisse !== 0 || totaux.previsionSemaineDecaisse !== 0) && (
                <tfoot>
                  <tr style={{ background: 'white', borderTop: '2px solid var(--encre)', fontWeight: 700 }}>
                    <td>Total</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)', fontWeight: 700 }}>{formaterMontant(totaux.previsionSemaineEncaisse)}</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 700 }}>{formaterMontant(totaux.previsionSemaineDecaisse)}</td>
                    <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700 }}>{formaterMontant(totaux.previsionSemaineEncaisse - totaux.previsionSemaineDecaisse)}</td>
                    <td></td>
                  </tr>
                  <tr style={{ background: 'var(--marque-jaune-fond)', fontWeight: 700 }}>
                    <td colSpan={3}>Solde de fin de semaine</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: '#8A6407' }}>{formaterMontant(totaux.soldeTheoriqueSemaine)}</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>

      <div ref={refCategorie} className="carte page-impression" style={{ overflow: 'hidden', marginBottom: 14 }}>
        <div style={{ padding: '16px 20px 4px', display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <div>
            <h3 style={{ fontSize: 15 }}>Encaissements et décaissements par catégorie</h3>
            <div style={{ fontSize: 12, color: 'var(--encre-doux)' }}>Du {formaterDate(periodeDebut)} au {formaterDate(auj)}</div>
          </div>
          <BoutonsExport
            titre="Encaissements et décaissements par catégorie"
            entetes={entetesGroupesActivite}
            lignes={lignesGroupesActivite}
            elementRef={refCategorie}
            nomBase={`par_categorie_${auj}`}
          />
        </div>
        {groupesActivite.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucun mouvement catégorisé sur la période.</div>
        ) : (
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table className="tableau-confort">
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Rubrique / sous-rubrique</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Encaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Décaissements</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Solde net</th>
                </tr>
              </thead>
              <tbody>
                {groupesActivite.map((g) => (
                  <Fragment key={g.type}>
                    <tr style={{ background: 'var(--marque-jaune-fond)' }}>
                      <td colSpan={4} style={{ fontWeight: 700, color: '#8A6407' }}>{g.numero} — {g.label}</td>
                    </tr>
                    {g.categories.map((c) => (
                      <tr key={c.nom}>
                        <td style={{ paddingLeft: 26 }}>{c.nom}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(c.encaissements)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(c.decaissements)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: c.encaissements - c.decaissements >= 0 ? 'var(--succes)' : 'var(--danger)' }}>
                          {formaterMontant(c.encaissements - c.decaissements)}
                        </td>
                      </tr>
                    ))}
                    <tr style={{ background: '#FBFAF7', fontStyle: 'italic' }}>
                      <td style={{ paddingLeft: 26 }}>Sous-total {g.label}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)', fontWeight: 600 }}>{formaterMontant(g.totalEnc)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 600 }}>{formaterMontant(g.totalDec)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(g.totalEnc - g.totalDec)}</td>
                    </tr>
                  </Fragment>
                ))}
                <tr style={{ background: '#FAF9F5', fontWeight: 700 }}>
                  <td>Total général</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(parCategorieDetail.reduce((s, c) => s + c.encaissements, 0))}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(parCategorieDetail.reduce((s, c) => s + c.decaissements, 0))}</td>
                  <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(parCategorieDetail.reduce((s, c) => s + c.encaissements - c.decaissements, 0))}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div ref={refSynthese} className="carte page-impression" style={{ overflow: 'hidden', marginBottom: 14 }}>
        <div style={{ padding: '16px 20px 4px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15 }}>Synthèse annuelle des encaissements et décaissements</h3>
              <div style={{ fontSize: 12, color: 'var(--encre-doux)' }}>Cascade mensuelle, du solde d'ouverture au 1er janvier au solde de fin d'année</div>
            </div>
            <BoutonsExport
              titre="Synthèse annuelle des encaissements et décaissements"
              entetes={entetesSynthese}
              lignes={lignesSynthese}
              elementRef={refSynthese}
              nomBase={`synthese_annuelle_${exercice}`}
            />
          </div>
          <div className="no-print" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ margin: 0 }}>Exercice</label>
            <select value={exercice} onChange={(e) => setExercice(Number(e.target.value))} style={{ width: 100 }}>
              {exercicesDisponibles.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
        </div>
        <div className="tableau-impression" style={{ overflowX: 'auto', padding: '0 4px 4px' }}>
          <table className="tableau-compact" style={{ width: '100%' }}>
            <thead>
              <tr style={{ background: 'var(--marque-vert-profond)' }}>
                <th style={{ position: 'sticky', left: 0, background: 'var(--marque-vert-profond)', color: 'white' }}>{exercice}</th>
                {synthese.mois.map((m) => <th key={m.label} style={{ textAlign: 'right', color: 'white' }}>{m.label}</th>)}
                <th style={{ textAlign: 'right', color: 'white', borderLeft: '1px solid rgba(255,255,255,0.3)' }}>Année</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ background: 'white' }}>
                <td style={{ position: 'sticky', left: 0, background: 'white', fontWeight: 600 }}>Solde d'ouverture</td>
                {synthese.mois.map((m) => <td key={m.label} className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(m.ouverture)}</td>)}
                <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, borderLeft: '1px solid var(--bordure)' }}>{formaterMontant(synthese.soldeOuvertureAnnee)}</td>
              </tr>
              <tr style={{ background: 'white' }}>
                <td style={{ position: 'sticky', left: 0, background: 'white' }}>Encaissements</td>
                {synthese.mois.map((m) => <td key={m.label} className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(m.encaissements)}</td>)}
                <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)', fontWeight: 600, borderLeft: '1px solid var(--bordure)' }}>{formaterMontant(synthese.totalEncaissements)}</td>
              </tr>
              <tr style={{ background: 'white' }}>
                <td style={{ position: 'sticky', left: 0, background: 'white' }}>Décaissements</td>
                {synthese.mois.map((m) => <td key={m.label} className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(m.decaissements)}</td>)}
                <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)', fontWeight: 600, borderLeft: '1px solid var(--bordure)' }}>{formaterMontant(synthese.totalDecaissements)}</td>
              </tr>
              <tr style={{ background: 'var(--marque-vert-profond)', fontWeight: 700 }}>
                <td style={{ position: 'sticky', left: 0, background: 'var(--marque-vert-profond)', color: 'white' }}>Solde de fin de période</td>
                {synthese.mois.map((m) => <td key={m.label} className="chiffre" style={{ textAlign: 'right', color: 'white' }}>{formaterMontant(m.fermeture)}</td>)}
                <td className="chiffre" style={{ textAlign: 'right', color: 'white', borderLeft: '1px solid rgba(255,255,255,0.3)' }}>{formaterMontant(synthese.soldeFermetureAnnee)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="no-print" style={{ padding: '14px 20px 18px' }}>
          <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 8 }}>Évolution du solde de fin de mois sur {exercice}</div>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={synthese.mois}>
              <CartesianGrid stroke="#EFEEE8" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11.5, fill: '#8B948E' }} axisLine={{ stroke: '#E4E1D8' }} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: '#8B948E' }} axisLine={false} tickLine={false} width={70}
                tickFormatter={(v) => new Intl.NumberFormat('fr-FR', { notation: 'compact' }).format(v)} />
              <Tooltip formatter={(v) => formaterMontant(v)} contentStyle={{ borderRadius: 8, border: '1px solid #E4E1D8', fontSize: 13 }} />
              <Line type="monotone" dataKey="fermeture" name="Solde de fin de mois" stroke="var(--marque-rouge)" strokeWidth={2.5} dot={{ r: 4, fill: 'var(--marque-rouge)' }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 16 }}>
        <div ref={refEcheances} className="carte" style={{ padding: 12 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
            <div>
              <h3 style={{ fontSize: 15, marginBottom: 4 }}>Échéances à venir</h3>
              <div style={{ fontSize: 12, color: 'var(--encre-doux)', marginBottom: 10 }}>30 prochains jours, court et long terme confondus</div>
            </div>
            <BoutonsExport
              titre="Échéances à venir"
              entetes={entetesEcheances}
              lignes={lignesEcheances}
              elementRef={refEcheances}
              nomBase={`echeances_${auj}`}
            />
          </div>
          {prochainesEcheances.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>Aucune échéance prévue dans les 30 prochains jours.</div>
          ) : (
            <div className="tableau-impression" style={{ overflowX: 'auto' }}>
              <table className="tableau-confort">
                <thead>
                  <tr style={{ background: 'var(--marque-vert-profond)' }}>
                    <th style={{ color: 'white' }}>Date</th>
                    <th style={{ color: 'white' }}>Libellé</th>
                    <th style={{ color: 'white' }}>Catégorie / source</th>
                    <th style={{ textAlign: 'right', color: 'white' }}>Encaissements</th>
                    <th style={{ textAlign: 'right', color: 'white' }}>Décaissements</th>
                  </tr>
                </thead>
                <tbody>
                  {prochainesEcheances.map((e, i) => (
                    <tr key={i}>
                      <td>{formaterDateCourte(e.date)}</td>
                      <td style={{ fontWeight: 600 }}>{e.libelle || 'Sans libellé'}</td>
                      <td style={{ color: 'var(--encre-doux)' }}>{e.categorie || 'Non catégorisé'} · {e.source}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{e.sens === 'encaissement' ? formaterMontant(e.montant) : formaterMontant(0)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{e.sens === 'decaissement' ? formaterMontant(e.montant) : formaterMontant(0)}</td>
                    </tr>
                  ))}
                  <tr style={{ background: '#FAF9F5', fontWeight: 700 }}>
                    <td colSpan={3}>Total</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(prochainesEcheances.filter((e) => e.sens === 'encaissement').reduce((s, e) => s + Number(e.montant), 0))}</td>
                    <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(prochainesEcheances.filter((e) => e.sens === 'decaissement').reduce((s, e) => s + Number(e.montant), 0))}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function Entete({ profile }) {
  const heure = new Date().getHours()
  const salutation = heure < 12 ? 'Bonjour' : heure < 18 ? 'Bon après-midi' : 'Bonsoir'
  const photo = photoPourNom(profile?.nom)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
      {photo && <img src={photo} alt={profile?.nom} style={{ width: 184, height: 184, borderRadius: '50%', objectFit: 'cover', border: '3px solid white', boxShadow: '0 2px 10px rgba(0,0,0,0.18)' }} />}
      <div>
        <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>{salutation}, {profile?.nom?.split(' ')[0] || profile?.email}</div>
        <h1 style={{ fontSize: 26 }}>Tableau de bord — Trésorerie</h1>
      </div>
    </div>
  )
}

// Petit bandeau de 3 boutons (PDF / Excel / CSV) pour exporter UN tableau du
// tableau de bord indépendamment des autres. Le PDF capture le tableau (via
// elementRef) exactement tel qu'il s'affiche à l'écran — mêmes polices,
// couleurs et fonds — plutôt que de le reconstruire ; Excel et CSV restent
// basés sur les données (entetes/lignes) pour rester exploitables.
function BoutonsExport({ titre, entetes, lignes, elementRef, nomBase }) {
  if (!lignes || lignes.length === 0) return null

  const gerer = async (e, action) => {
    e.stopPropagation()
    await action()
  }

  return (
    <div className="no-print" style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexShrink: 0 }}>
      <button
        onClick={(e) => gerer(e, () => exporterElementPDF(`${nomBase}.pdf`, titre, elementRef?.current))}
        className="btn btn-fantome"
        title="Exporter ce tableau en PDF"
        style={{ padding: '4px 9px', fontSize: 11 }}
      >PDF</button>
      <button
        onClick={(e) => gerer(e, () => exporterExcel(`${nomBase}.xlsx`, [{ nom: titre.slice(0, 31), entetes, lignes }]))}
        className="btn btn-fantome"
        title="Exporter ce tableau en Excel"
        style={{ padding: '4px 9px', fontSize: 11 }}
      >Excel</button>
      <button
        onClick={(e) => gerer(e, () => exporterCsv(`${nomBase}.csv`, entetes, lignes))}
        className="btn btn-fantome"
        title="Exporter ce tableau en CSV"
        style={{ padding: '4px 9px', fontSize: 11 }}
      >CSV</button>
    </div>
  )
}

function CarteChiffre({ titre, valeur, fond, signe, sombre = false }) {
  // Quand aucun signe n'est imposé (cartes "Solde..."), on affiche le vrai
  // signe de la valeur (moins si négative) au lieu de le masquer avec Math.abs.
  const signeAffiche = signe !== undefined ? signe : (valeur < 0 ? '−' : '')
  return (
    <div className="carte" style={{ padding: '12px 16px', background: fond, border: '3px solid white' }}>
      <div style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: '0.04em', color: sombre ? 'rgba(30,36,34,0.72)' : 'rgba(255,255,255,0.82)', marginBottom: 5, fontWeight: sombre ? 600 : 400 }}>{titre}</div>
      <div className="chiffre" style={{ fontSize: 17, color: sombre ? 'var(--encre)' : 'white', fontWeight: 600 }}>
        {signeAffiche}{formaterMontant(Math.abs(valeur))}
      </div>
    </div>
  )
}
