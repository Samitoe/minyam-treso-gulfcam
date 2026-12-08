import { Fragment, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'

const VIDE_LC = { reference: '', compte_id: '', trader: '', produit: '', montant: '', date_emission: aujourdHui(), date_echeance: '', notes: '' }
const LIBELLES_PRODUIT = { super: 'Super', gasoil: 'Gasoil', jet_a1: 'Jet A1', petrole: 'Pétrole', gpl: 'GPL', mixte: 'Mixte' }
const LIBELLES_STATUT = { en_cours: 'En cours', soldee: 'Soldée', en_retard: 'En retard' }
const MARKETEURS_SUGGERES = ['Total', 'Tradex', 'Gulfcam', 'Neptune', 'Bocom']
const VIDE_REMB = { categorie_source: 'marketeur', source_libre: 'Total', facturation_id: '', montant: '', date_reglement: aujourdHui(), reference: '', notes: '' }
const VIDE_FACT = { categorie_source: 'marketeur', source_libre: 'Total', montant: '', date_facturation: aujourdHui(), date_echeance: '', reference: '', notes: '' }
const nomFichier = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9-_]+/g, '_').toLowerCase()

export default function LettresCredit() {
  const { peutModifier, peutSaisir } = useAuth()
  const [comptes, setComptes] = useState([])
  const [lettres, setLettres] = useState([])
  const [remboursementsParLC, setRemboursementsParLC] = useState({})
  const [facturationsParLC, setFacturationsParLC] = useState({})
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [form, setForm] = useState(VIDE_LC)
  const [erreur, setErreur] = useState('')
  const [ouvert, setOuvert] = useState({})
  const [ouvertSource, setOuvertSource] = useState({})
  const [ouvertLC, setOuvertLC] = useState({})
  const [ouvertLCClient, setOuvertLCClient] = useState({})
  const [filtreStatut, setFiltreStatut] = useState('en_cours')
  const [ajoutRemb, setAjoutRemb] = useState({})
  const [ajoutFact, setAjoutFact] = useState({})

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: lc }, { data: remb }, { data: fact }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      recupererTout(() => supabase.from('lettres_credit').select('*, comptes(nom)').order('date_echeance', { ascending: true })),
      recupererTout(() => supabase.from('lc_remboursements').select('*').order('date_reglement', { ascending: true })),
      recupererTout(() => supabase.from('lc_facturations').select('*').order('date_facturation', { ascending: true }))
    ])
    setComptes(c || [])
    setLettres(lc || [])
    const groupe = {}
    ;(remb || []).forEach((r) => {
      if (!groupe[r.lettre_credit_id]) groupe[r.lettre_credit_id] = []
      groupe[r.lettre_credit_id].push(r)
    })
    setRemboursementsParLC(groupe)
    const groupeFact = {}
    ;(fact || []).forEach((f) => {
      if (!groupeFact[f.lettre_credit_id]) groupeFact[f.lettre_credit_id] = []
      groupeFact[f.lettre_credit_id].push(f)
    })
    setFacturationsParLC(groupeFact)
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!form.reference.trim() || !(Number(form.montant) > 0) || !form.date_emission) {
      setErreur('Renseignez au moins la référence, le montant et la date d\'émission.')
      return
    }
    const donnees = {
      reference: form.reference.trim(), compte_id: form.compte_id || null, trader: form.trader || null,
      produit: form.produit || null, montant: Number(form.montant), date_emission: form.date_emission,
      date_echeance: form.date_echeance || null, notes: form.notes || null
    }
    const { error } = modificationId
      ? await supabase.from('lettres_credit').update(donnees).eq('id', modificationId)
      : await supabase.from('lettres_credit').insert(donnees)
    if (error) { setErreur(error.message); return }
    annulerFormulaire()
    charger()
  }

  const ouvrirModification = (lc) => {
    setForm({
      reference: lc.reference, compte_id: lc.compte_id || '', trader: lc.trader || '', produit: lc.produit || '',
      montant: lc.montant, date_emission: lc.date_emission, date_echeance: lc.date_echeance || '', notes: lc.notes || ''
    })
    setModificationId(lc.id)
    setErreur('')
    setFormulaireOuvert(true)
  }
  const annulerFormulaire = () => { setForm(VIDE_LC); setModificationId(null); setFormulaireOuvert(false); setErreur('') }

  const changerStatut = async (id, statut) => { await supabase.from('lettres_credit').update({ statut }).eq('id', id); charger() }
  const supprimerLC = async (id) => {
    if (!confirm('Supprimer cette lettre de crédit et tous ses remboursements enregistrés ?')) return
    const { error } = await supabase.from('lettres_credit').delete().eq('id', id)
    if (error) alert(error.message)
    charger()
  }

  const ajouterRemboursement = async (lcId) => {
    const saisie = ajoutRemb[lcId]
    if (!saisie || !(Number(saisie.montant) > 0) || !saisie.date_reglement) return
    const { error } = await supabase.from('lc_remboursements').insert({
      lettre_credit_id: lcId,
      facturation_id: saisie.facturation_id || null,
      categorie_source: saisie.categorie_source,
      source_libre: saisie.categorie_source === 'marketeur' ? (saisie.source_libre || null) : null,
      montant: Number(saisie.montant), date_reglement: saisie.date_reglement,
      reference: saisie.reference || null, notes: saisie.notes || null
    })
    if (error) { alert(error.message); return }
    setAjoutRemb((a) => ({ ...a, [lcId]: { ...VIDE_REMB } }))
    charger()
  }
  const supprimerRemboursement = async (id) => {
    if (!confirm('Supprimer ce remboursement ?')) return
    await supabase.from('lc_remboursements').delete().eq('id', id)
    charger()
  }

  const ajouterFacturation = async (lcId) => {
    const saisie = ajoutFact[lcId]
    if (!saisie || !(Number(saisie.montant) > 0) || !saisie.date_facturation) return
    const donnees = {
      categorie_source: saisie.categorie_source,
      source_libre: saisie.categorie_source === 'marketeur' ? (saisie.source_libre || null) : null,
      montant: Number(saisie.montant), date_facturation: saisie.date_facturation, date_echeance: saisie.date_echeance || null,
      reference: saisie.reference || null, notes: saisie.notes || null
    }
    const { error } = saisie._modifId
      ? await supabase.from('lc_facturations').update(donnees).eq('id', saisie._modifId)
      : await supabase.from('lc_facturations').insert({ ...donnees, lettre_credit_id: lcId })
    if (error) { alert(error.message); return }
    setAjoutFact((a) => ({ ...a, [lcId]: { ...VIDE_FACT } }))
    charger()
  }
  const ouvrirModificationFacturation = (lc, f) => {
    setAjoutFact((a) => ({
      ...a,
      [lc.id]: {
        categorie_source: f.categorie_source, source_libre: f.source_libre || (f.categorie_source === 'marketeur' ? 'Total' : ''),
        montant: f.montant, date_facturation: f.date_facturation, date_echeance: f.date_echeance || '',
        reference: f.reference || '', notes: f.notes || '', _modifId: f.id
      }
    }))
  }
  const annulerModificationFacturation = (lcId) => setAjoutFact((a) => ({ ...a, [lcId]: { ...VIDE_FACT } }))
  const supprimerFacturation = async (id) => {
    if (!confirm('Supprimer cette facturation ?')) return
    await supabase.from('lc_facturations').delete().eq('id', id)
    charger()
  }

  const libelleSource = (r) => r.categorie_source === 'minfi' ? 'MINFI' : r.categorie_source === 'csph' ? 'CSPH' : (r.source_libre || 'Marketeur')

  const lettresAvecSuivi = useMemo(() => lettres.map((lc) => {
    const remboursements = remboursementsParLC[lc.id] || []
    const totalRembourse = remboursements.reduce((s, r) => s + Number(r.montant), 0)
    const totalMarketeurs = remboursements.filter((r) => r.categorie_source === 'marketeur').reduce((s, r) => s + Number(r.montant), 0)
    const totalMinfi = remboursements.filter((r) => r.categorie_source === 'minfi').reduce((s, r) => s + Number(r.montant), 0)
    const totalCsph = remboursements.filter((r) => r.categorie_source === 'csph').reduce((s, r) => s + Number(r.montant), 0)
    const solde = Number(lc.montant) - totalRembourse
    const pourcentage = lc.montant > 0 ? Math.min(100, Math.round((totalRembourse / lc.montant) * 100)) : 0

    // Facturation = montant facturé/réclamé à chaque source (marketeur,
    // MINFI, CSPH) ; distinct des remboursements, qui sont ce qui a
    // effectivement été réglé. Solde par source = facturé − payé.
    const facturationsBrutes = facturationsParLC[lc.id] || []
    const paiementsParFacture = {}
    remboursements.forEach((r) => {
      if (r.facturation_id) paiementsParFacture[r.facturation_id] = (paiementsParFacture[r.facturation_id] || 0) + Number(r.montant)
    })
    // Chaque facture porte son propre payé/reste, pour pouvoir la régler
    // intégralement ou partiellement depuis le formulaire de règlement.
    const facturations = facturationsBrutes.map((f) => {
      const paye = paiementsParFacture[f.id] || 0
      return { ...f, paye, reste: Number(f.montant) - paye }
    })
    const totalFacture = facturations.reduce((s, f) => s + Number(f.montant), 0)
    const totalFactureMarketeurs = facturations.filter((f) => f.categorie_source === 'marketeur').reduce((s, f) => s + Number(f.montant), 0)
    const totalFactureMinfi = facturations.filter((f) => f.categorie_source === 'minfi').reduce((s, f) => s + Number(f.montant), 0)
    const totalFactureCsph = facturations.filter((f) => f.categorie_source === 'csph').reduce((s, f) => s + Number(f.montant), 0)
    const soldeMarketeurs = totalFactureMarketeurs - totalMarketeurs
    const soldeMinfi = totalFactureMinfi - totalMinfi
    const soldeCsph = totalFactureCsph - totalCsph

    return {
      ...lc, remboursements, totalRembourse, totalMarketeurs, totalMinfi, totalCsph, solde, pourcentage,
      facturations, totalFacture, totalFactureMarketeurs, totalFactureMinfi, totalFactureCsph,
      soldeMarketeurs, soldeMinfi, soldeCsph
    }
  }), [lettres, remboursementsParLC, facturationsParLC])

  // Dès qu'un marketeur est facturé ou réglé — sur n'importe quelle LC — son
  // nom doit apparaître dans toutes les listes déroulantes (facturation
  // comme règlements), sans avoir à le retaper.
  const marketeursConnus = useMemo(() => {
    const noms = new Set(MARKETEURS_SUGGERES)
    lettresAvecSuivi.forEach((lc) => {
      lc.facturations.forEach((f) => { if (f.categorie_source === 'marketeur' && f.source_libre) noms.add(f.source_libre) })
      lc.remboursements.forEach((r) => { if (r.categorie_source === 'marketeur' && r.source_libre) noms.add(r.source_libre) })
    })
    return Array.from(noms)
  }, [lettresAvecSuivi])

  // Vue transversale : facturé / payé / solde cumulés sur toutes les LC,
  // regroupés par entité (chaque marketeur nommément, puis MINFI, puis CSPH).
  const suiviParSource = useMemo(() => {
    const map = {}
    const cumuler = (categorie, sourceLibre, facture, paye, entree) => {
      const cle = categorie === 'marketeur' ? `marketeur:${sourceLibre || 'Autre'}` : categorie
      const libelle = categorie === 'minfi' ? 'MINFI' : categorie === 'csph' ? 'CSPH' : (sourceLibre || 'Marketeur')
      if (!map[cle]) map[cle] = { libelle, categorie, facture: 0, paye: 0, entrees: [] }
      map[cle].facture += facture
      map[cle].paye += paye
      map[cle].entrees.push(entree)
    }
    lettresAvecSuivi.forEach((lc) => {
      lc.facturations.forEach((f) => cumuler(f.categorie_source, f.source_libre, Number(f.montant), 0,
        { id: `f-${f.id}`, type: 'facture', date: f.date_facturation, reference: lc.reference, detail: f.reference, montant: Number(f.montant) }))
      lc.remboursements.forEach((r) => cumuler(r.categorie_source, r.source_libre, 0, Number(r.montant),
        { id: `r-${r.id}`, type: 'paye', date: r.date_reglement, reference: lc.reference, detail: r.reference, montant: Number(r.montant) }))
    })
    return Object.values(map)
      .map((v) => ({ ...v, solde: v.facture - v.paye, entrees: v.entrees.sort((a, b) => a.date.localeCompare(b.date)) }))
      .sort((a, b) => (a.categorie === b.categorie ? a.libelle.localeCompare(b.libelle) : a.categorie === 'marketeur' ? -1 : b.categorie === 'marketeur' ? 1 : a.categorie.localeCompare(b.categorie)))
  }, [lettresAvecSuivi])

  const totalSuiviSource = useMemo(() => suiviParSource.reduce((acc, s) => ({
    facture: acc.facture + s.facture, paye: acc.paye + s.paye, solde: acc.solde + s.solde
  }), { facture: 0, paye: 0, solde: 0 }), [suiviParSource])

  // Même vue, mais regroupée par lettre de crédit plutôt que par client :
  // facturé / payé / solde cumulés sur une LC, tous clients confondus.
  const suiviParLC = useMemo(() => lettresAvecSuivi
    .filter((lc) => lc.totalFacture !== 0 || lc.totalRembourse !== 0)
    .map((lc) => {
      const map = {}
      const cumuler = (categorie, sourceLibre, facture, paye, entree) => {
        const cle = categorie === 'marketeur' ? `marketeur:${sourceLibre || 'Autre'}` : categorie
        const libelle = categorie === 'minfi' ? 'MINFI' : categorie === 'csph' ? 'CSPH' : (sourceLibre || 'Marketeur')
        if (!map[cle]) map[cle] = { libelle, categorie, facture: 0, paye: 0, entrees: [] }
        map[cle].facture += facture
        map[cle].paye += paye
        map[cle].entrees.push(entree)
      }
      lc.facturations.forEach((f) => cumuler(f.categorie_source, f.source_libre, Number(f.montant), 0,
        { id: `f-${f.id}`, type: 'facture', date: f.date_facturation, detail: f.reference, montant: Number(f.montant) }))
      lc.remboursements.forEach((r) => cumuler(r.categorie_source, r.source_libre, 0, Number(r.montant),
        { id: `r-${r.id}`, type: 'paye', date: r.date_reglement, detail: r.reference, montant: Number(r.montant) }))
      const clients = Object.values(map)
        .map((v) => ({ ...v, solde: v.facture - v.paye, entrees: v.entrees.sort((a, b) => a.date.localeCompare(b.date)) }))
        .sort((a, b) => (a.categorie === b.categorie ? a.libelle.localeCompare(b.libelle) : a.categorie === 'marketeur' ? -1 : b.categorie === 'marketeur' ? 1 : a.categorie.localeCompare(b.categorie)))
      return { id: lc.id, reference: lc.reference, facture: lc.totalFacture, paye: lc.totalRembourse, solde: lc.totalFacture - lc.totalRembourse, clients }
    })
    .sort((a, b) => a.reference.localeCompare(b.reference)), [lettresAvecSuivi])

  const totalSuiviLC = useMemo(() => suiviParLC.reduce((acc, s) => ({
    facture: acc.facture + s.facture, paye: acc.paye + s.paye, solde: acc.solde + s.solde
  }), { facture: 0, paye: 0, solde: 0 }), [suiviParLC])

  const lettresFiltrees = useMemo(
    () => lettresAvecSuivi.filter((lc) => filtreStatut === 'toutes' || lc.statut === filtreStatut),
    [lettresAvecSuivi, filtreStatut]
  )

  const totaux = useMemo(() => {
    const enCours = lettresAvecSuivi.filter((lc) => lc.statut !== 'soldee')
    return {
      montantTotal: enCours.reduce((s, lc) => s + Number(lc.montant), 0),
      totalRembourse: enCours.reduce((s, lc) => s + lc.totalRembourse, 0),
      soldeRestant: enCours.reduce((s, lc) => s + lc.solde, 0),
      nbEnCours: enCours.length
    }
  }, [lettresAvecSuivi])

  const entetesExport = ['Référence', 'Banque', 'Trader', 'Produit', 'Montant LC', 'Total remboursé', 'Solde restant', '% couvert', 'Statut']
  const lignesExport = lettresFiltrees.map((lc) => [
    lc.reference, lc.comptes?.nom || '', lc.trader || '', lc.produit ? LIBELLES_PRODUIT[lc.produit] : '',
    lc.montant, lc.totalRembourse, lc.solde, `${lc.pourcentage}%`, LIBELLES_STATUT[lc.statut]
  ])
  const exporterPdfHandler = () => exporterPDF('lettres_credit.pdf', 'Suivi des lettres de crédit', [{ entetes: entetesExport, lignes: lignesExport.map((l) => l.map((v, i) => ([4, 5, 6].includes(i) ? formaterMontant(v) : v))) }])
  const exporterExcelHandler = () => exporterExcel('lettres_credit.xlsx', [{ nom: 'Lettres de crédit', entetes: entetesExport, lignes: lignesExport }])
  const exporterCsvHandler = () => exporterCsv('lettres_credit.csv', entetesExport, lignesExport)

  const entetesSource = ['Clients', 'Facturé', 'Payé', 'Solde']
  const lignesSource = [
    ...suiviParSource.map((s) => [s.libelle, s.facture, s.paye, s.solde]),
    ['Total', totalSuiviSource.facture, totalSuiviSource.paye, totalSuiviSource.solde]
  ]
  const exporterPdfSourceHandler = () => exporterPDF('facturation_par_source.pdf', 'Facturation par marketeur / MINFI / CSPH', [{ entetes: entetesSource, lignes: lignesSource.map((l) => l.map((v, i) => (i > 0 ? formaterMontant(v) : v))) }])
  const exporterExcelSourceHandler = () => exporterExcel('facturation_par_source.xlsx', [{ nom: 'Facturation par source', entetes: entetesSource, lignes: lignesSource }])
  const exporterCsvSourceHandler = () => exporterCsv('facturation_par_source.csv', entetesSource, lignesSource)

  const entetesLC = ['Lettre de crédit', 'Clients', 'Facturé', 'Payé', 'Solde']
  const lignesLC = [
    ...suiviParLC.flatMap((s) => [
      [s.reference, 'Total LC', s.facture, s.paye, s.solde],
      ...s.clients.map((c) => [s.reference, c.libelle, c.facture, c.paye, c.solde])
    ]),
    ['Total', '', totalSuiviLC.facture, totalSuiviLC.paye, totalSuiviLC.solde]
  ]
  const exporterPdfLCHandler = () => exporterPDF('facturation_par_lc.pdf', 'Facturation par lettre de crédit', [{ entetes: entetesLC, lignes: lignesLC.map((l) => l.map((v, i) => (i >= 2 ? formaterMontant(v) : v))) }])
  const exporterExcelLCHandler = () => exporterExcel('facturation_par_lc.xlsx', [{ nom: 'Facturation par LC', entetes: entetesLC, lignes: lignesLC }])
  const exporterCsvLCHandler = () => exporterCsv('facturation_par_lc.csv', entetesLC, lignesLC)

  if (chargement) return <div style={{ color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Lettres de crédit</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>
            Suivi de couverture : montant de la LC face aux remboursements reçus (marketeurs, MINFI, CSPH)
          </div>
        </div>
        {peutModifier && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvelle LC'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-vert-profond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Montant total des LC en cours</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.montantTotal)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: 'var(--succes)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Total remboursé</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.totalRembourse)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-rouge)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Reste à couvrir</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.soldeRestant)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: '#8A6407', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>LC en cours</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{totaux.nbEnCours}</div>
        </div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '0 0 16px' }}>
        <button onClick={exporterPdfHandler} className="btn btn-fantome">Exporter PDF</button>
        <button onClick={exporterExcelHandler} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={exporterCsvHandler} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      <div className="carte page-impression" style={{ padding: 20, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>Facturation par marketeur / MINFI / CSPH</div>
            <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>Cumul sur toutes les lettres de crédit : montant facturé, montant payé, et solde restant par source.</div>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8 }}>
            <button onClick={exporterPdfSourceHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>PDF</button>
            <button onClick={exporterExcelSourceHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>Excel</button>
            <button onClick={exporterCsvSourceHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>CSV</button>
          </div>
        </div>
        {suiviParSource.length === 0 ? (
          <div style={{ color: 'var(--encre-doux)', fontSize: 13.5 }}>Aucune facturation ni aucun règlement enregistré pour l'instant.</div>
        ) : (
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Clients</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Facturé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Payé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Solde</th>
                </tr>
              </thead>
              <tbody>
                {suiviParSource.map((s) => {
                  const estOuverte = !!ouvertSource[s.libelle]
                  return (
                    <Fragment key={s.libelle}>
                      <tr onClick={() => setOuvertSource((o) => ({ ...o, [s.libelle]: !o[s.libelle] }))} style={{ cursor: 'pointer' }}>
                        <td>
                          <span style={{ display: 'inline-block', width: 14, color: 'var(--encre-doux)', fontSize: 10 }}>{estOuverte ? '▾' : '▸'}</span>
                          {s.libelle}
                          {s.categorie !== 'marketeur' && (
                            <span style={{ marginLeft: 8, fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: s.categorie === 'minfi' ? 'var(--marque-jaune-fond)' : '#EDEDF2', color: s.categorie === 'minfi' ? '#8A6407' : '#454A6B' }}>
                              {s.categorie === 'minfi' ? 'État' : 'Subvention GPL'}
                            </span>
                          )}
                        </td>
                        <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(s.facture)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(s.paye)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700, color: s.solde > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(s.solde)}</td>
                      </tr>
                      {estOuverte && s.entrees.map((e) => (
                        <tr key={e.id} style={{ background: '#FBFAF7' }}>
                          <td style={{ paddingLeft: 30, color: 'var(--encre-doux)' }}>
                            <span style={{ color: '#B7B2A3', marginRight: 6 }}>{formaterDate(e.date)}</span>
                            LC {e.reference}{e.detail ? ` — ${e.detail}` : ''}
                            <span style={{ marginLeft: 8, fontSize: 10.5, padding: '2px 7px', borderRadius: 20, fontWeight: 600, background: e.type === 'facture' ? 'var(--marque-jaune-fond)' : 'var(--succes-fond)', color: e.type === 'facture' ? '#8A6407' : 'var(--succes)' }}>
                              {e.type === 'facture' ? 'Facturé' : 'Payé'}
                            </span>
                          </td>
                          <td className="chiffre" style={{ textAlign: 'right', color: 'var(--encre-doux)' }}>{e.type === 'facture' ? formaterMontant(e.montant) : ''}</td>
                          <td className="chiffre" style={{ textAlign: 'right', color: 'var(--encre-doux)' }}>{e.type === 'paye' ? formaterMontant(e.montant) : ''}</td>
                          <td></td>
                        </tr>
                      ))}
                      {estOuverte && s.entrees.length === 0 && (
                        <tr style={{ background: '#FBFAF7' }}><td colSpan={4} style={{ paddingLeft: 30, color: 'var(--encre-doux)' }}>Aucune écriture.</td></tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: 'white', borderTop: '2px solid var(--encre)', fontWeight: 700 }}>
                  <td>Total</td>
                  <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(totalSuiviSource.facture)}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(totalSuiviSource.paye)}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: totalSuiviSource.solde > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(totalSuiviSource.solde)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <div className="carte page-impression" style={{ padding: 20, marginBottom: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>Facturation par lettre de crédit</div>
            <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>Même suivi, mais regroupé par LC plutôt que par client : montant facturé, montant payé, et solde restant.</div>
          </div>
          <div className="no-print" style={{ display: 'flex', gap: 8 }}>
            <button onClick={exporterPdfLCHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>PDF</button>
            <button onClick={exporterExcelLCHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>Excel</button>
            <button onClick={exporterCsvLCHandler} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>CSV</button>
          </div>
        </div>
        {suiviParLC.length === 0 ? (
          <div style={{ color: 'var(--encre-doux)', fontSize: 13.5 }}>Aucune facturation ni aucun règlement enregistré pour l'instant.</div>
        ) : (
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Lettre de crédit</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Facturé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Payé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Solde</th>
                </tr>
              </thead>
              <tbody>
                {suiviParLC.map((s) => {
                  const estOuverte = !!ouvertLC[s.id]
                  return (
                    <Fragment key={s.id}>
                      <tr onClick={() => setOuvertLC((o) => ({ ...o, [s.id]: !o[s.id] }))} style={{ cursor: 'pointer' }}>
                        <td>
                          <span style={{ display: 'inline-block', width: 14, color: 'var(--encre-doux)', fontSize: 10 }}>{estOuverte ? '▾' : '▸'}</span>
                          {s.reference}
                        </td>
                        <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(s.facture)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(s.paye)}</td>
                        <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700, color: s.solde > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(s.solde)}</td>
                      </tr>
                      {estOuverte && s.clients.map((c) => {
                        const cleClient = `${s.id}:${c.libelle}`
                        const clientOuvert = !!ouvertLCClient[cleClient]
                        return (
                          <Fragment key={cleClient}>
                            <tr onClick={() => setOuvertLCClient((o) => ({ ...o, [cleClient]: !o[cleClient] }))} style={{ cursor: 'pointer', background: '#FBFAF7' }}>
                              <td style={{ paddingLeft: 30 }}>
                                <span style={{ display: 'inline-block', width: 14, color: 'var(--encre-doux)', fontSize: 10 }}>{clientOuvert ? '▾' : '▸'}</span>
                                {c.libelle}
                                {c.categorie !== 'marketeur' && (
                                  <span style={{ marginLeft: 8, fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: c.categorie === 'minfi' ? 'var(--marque-jaune-fond)' : '#EDEDF2', color: c.categorie === 'minfi' ? '#8A6407' : '#454A6B' }}>
                                    {c.categorie === 'minfi' ? 'État' : 'Subvention GPL'}
                                  </span>
                                )}
                              </td>
                              <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(c.facture)}</td>
                              <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(c.paye)}</td>
                              <td className="chiffre" style={{ textAlign: 'right', fontWeight: 700, color: c.solde > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(c.solde)}</td>
                            </tr>
                            {clientOuvert && c.entrees.map((e) => (
                              <tr key={e.id} style={{ background: '#F3F1EA' }}>
                                <td style={{ paddingLeft: 52, color: 'var(--encre-doux)' }}>
                                  <span style={{ color: '#B7B2A3', marginRight: 6 }}>{formaterDate(e.date)}</span>
                                  {e.detail || ''}
                                  <span style={{ marginLeft: 8, fontSize: 10.5, padding: '2px 7px', borderRadius: 20, fontWeight: 600, background: e.type === 'facture' ? 'var(--marque-jaune-fond)' : 'var(--succes-fond)', color: e.type === 'facture' ? '#8A6407' : 'var(--succes)' }}>
                                    {e.type === 'facture' ? 'Facturé' : 'Payé'}
                                  </span>
                                </td>
                                <td className="chiffre" style={{ textAlign: 'right', color: 'var(--encre-doux)' }}>{e.type === 'facture' ? formaterMontant(e.montant) : ''}</td>
                                <td className="chiffre" style={{ textAlign: 'right', color: 'var(--encre-doux)' }}>{e.type === 'paye' ? formaterMontant(e.montant) : ''}</td>
                                <td></td>
                              </tr>
                            ))}
                            {clientOuvert && c.entrees.length === 0 && (
                              <tr style={{ background: '#F3F1EA' }}><td colSpan={4} style={{ paddingLeft: 52, color: 'var(--encre-doux)' }}>Aucune écriture.</td></tr>
                            )}
                          </Fragment>
                        )
                      })}
                      {estOuverte && s.clients.length === 0 && (
                        <tr style={{ background: '#FBFAF7' }}><td colSpan={4} style={{ paddingLeft: 30, color: 'var(--encre-doux)' }}>Aucune écriture.</td></tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: 'white', borderTop: '2px solid var(--encre)', fontWeight: 700 }}>
                  <td>Total</td>
                  <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(totalSuiviLC.facture)}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(totalSuiviLC.paye)}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: totalSuiviLC.solde > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(totalSuiviLC.solde)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {formulaireOuvert && peutModifier && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24 }}>
          {modificationId && <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 14 }}>Modification d'une lettre de crédit existante.</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div>
              <label>Référence de la LC</label>
              <input required value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="Ex. LC 2026-014 BICEC" />
            </div>
            <div>
              <label>Banque</label>
              <select value={form.compte_id} onChange={(e) => setForm({ ...form, compte_id: e.target.value })}>
                <option value="">Non spécifiée</option>
                {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div>
              <label>Trader</label>
              <input value={form.trader} onChange={(e) => setForm({ ...form, trader: e.target.value })} placeholder="Ex. Vitol, Trafigura…" />
            </div>
            <div>
              <label>Produit</label>
              <select value={form.produit} onChange={(e) => setForm({ ...form, produit: e.target.value })}>
                <option value="">Non spécifié</option>
                {Object.entries(LIBELLES_PRODUIT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label>Montant de la LC (FCFA)</label>
              <input type="number" step="1" min="1" required value={form.montant} onChange={(e) => setForm({ ...form, montant: e.target.value })} />
            </div>
            <div>
              <label>Date d'émission</label>
              <input type="date" required value={form.date_emission} onChange={(e) => setForm({ ...form, date_emission: e.target.value })} />
            </div>
            <div>
              <label>Date d'échéance (tirage 90/120j)</label>
              <input type="date" value={form.date_echeance} onChange={(e) => setForm({ ...form, date_echeance: e.target.value })} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Notes (optionnel)</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
            {modificationId ? 'Enregistrer les modifications' : 'Enregistrer la lettre de crédit'}
          </button>
          {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginTop: 10 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['en_cours', 'En cours'], ['toutes', 'Toutes'], ['soldee', 'Soldées'], ['en_retard', 'En retard']].map(([v, l]) => (
          <button key={v} onClick={() => setFiltreStatut(v)} className="btn"
            style={{ background: filtreStatut === v ? 'var(--encre)' : 'transparent', color: filtreStatut === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      {lettresFiltrees.length === 0 ? (
        <div className="carte" style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucune lettre de crédit pour ce filtre.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {lettresFiltrees.map((lc) => {
            const estOuvert = !!ouvert[lc.id]
            const couverte = lc.solde <= 0
            const saisieRemb = ajoutRemb[lc.id] || VIDE_REMB
            const saisieFact = ajoutFact[lc.id] || VIDE_FACT
            return (
              <div key={lc.id} className="carte carte-cliquable">
                <div onClick={() => setOuvert((o) => ({ ...o, [lc.id]: !o[lc.id] }))} style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}>
                  <span style={{ fontSize: 12, color: 'var(--encre-doux)', width: 14 }}>{estOuvert ? '▾' : '▸'}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>
                      {lc.reference}
                      {lc.produit && <span style={{ marginLeft: 8, fontSize: 11, padding: '2px 8px', borderRadius: 20, background: 'var(--marque-jaune-fond)', color: '#8A6407', fontWeight: 600 }}>{LIBELLES_PRODUIT[lc.produit]}</span>}
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', display: 'flex', gap: 8, marginTop: 3 }}>
                      {lc.comptes && <span>{lc.comptes.nom} ·</span>}
                      {lc.trader && <span>{lc.trader} ·</span>}
                      <span>Émise le {formaterDate(lc.date_emission)}</span>
                      {lc.date_echeance && <span>· Échéance {formaterDate(lc.date_echeance)}</span>}
                    </div>
                    <div style={{ height: 5, background: '#EFEEE8', borderRadius: 3, marginTop: 8, overflow: 'hidden' }} className="barre-progression">
                      <div style={{ height: '100%', width: `${lc.pourcentage}%`, background: couverte ? 'var(--succes)' : 'var(--marque-rouge)', borderRadius: 3 }} />
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="chiffre" style={{ fontWeight: 700, color: couverte ? 'var(--succes)' : 'var(--danger)' }}>
                      {couverte ? 'Couverte' : formaterMontant(lc.solde) + ' restant'}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--encre-doux)' }}>{formaterMontant(lc.totalRembourse)} reçu sur {formaterMontant(lc.montant)} ({lc.pourcentage}%)</div>
                  </div>
                  {peutModifier && (
                    <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6 }}>
                      <button onClick={() => ouvrirModification(lc)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5 }}>Modifier</button>
                      <select value={lc.statut} onChange={(e) => changerStatut(lc.id, e.target.value)} style={{ width: 105, fontSize: 12.5 }}>
                        {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      <button onClick={() => supprimerLC(lc.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>Supprimer</button>
                    </div>
                  )}
                </div>

                {estOuvert && (() => {
                  const entetesSoldeLC = ['Clients', 'Facturé', 'Payé', 'Solde']
                  const lignesSoldeLC = [
                    ['Marketeurs', lc.totalFactureMarketeurs, lc.totalMarketeurs, lc.soldeMarketeurs],
                    ['MINFI (manque à gagner)', lc.totalFactureMinfi, lc.totalMinfi, lc.soldeMinfi],
                    ['CSPH (manque à gagner GPL)', lc.totalFactureCsph, lc.totalCsph, lc.soldeCsph]
                  ]
                  const base = nomFichier(lc.reference)
                  const exporterPdfSoldeLC = () => exporterPDF(`${base}_solde.pdf`, `Facturé / payé / solde — ${lc.reference}`, [{ entetes: entetesSoldeLC, lignes: lignesSoldeLC.map((l) => l.map((v, i) => (i > 0 ? formaterMontant(v) : v))) }])
                  const exporterExcelSoldeLC = () => exporterExcel(`${base}_solde.xlsx`, [{ nom: 'Solde par client', entetes: entetesSoldeLC, lignes: lignesSoldeLC }])
                  const exporterCsvSoldeLC = () => exporterCsv(`${base}_solde.csv`, entetesSoldeLC, lignesSoldeLC)

                  const entetesFactLC = ['Date facture', 'Échéance', 'Clients', 'N° facture', 'Montant', 'Statut']
                  const lignesFactLC = lc.facturations.map((f) => [
                    f.date_facturation, f.date_echeance || '', libelleSource(f), f.reference || '', f.montant,
                    f.reste <= 0 ? 'Soldée' : f.paye > 0 ? `Partielle (reste ${formaterMontant(f.reste)})` : 'Impayée'
                  ])
                  const exporterPdfFactLC = () => exporterPDF(`${base}_facturation.pdf`, `Facturation — ${lc.reference}`, [{ entetes: entetesFactLC, lignes: lignesFactLC.map((l) => l.map((v, i) => (i === 0 || i === 1 ? formaterDate(v) : i === 4 ? formaterMontant(v) : v))) }])
                  const exporterExcelFactLC = () => exporterExcel(`${base}_facturation.xlsx`, [{ nom: 'Facturation', entetes: entetesFactLC, lignes: lignesFactLC }])
                  const exporterCsvFactLC = () => exporterCsv(`${base}_facturation.csv`, entetesFactLC, lignesFactLC)

                  const entetesRembLC = ['Date', 'Clients', 'Facture réglée', 'Référence', 'Montant']
                  const lignesRembLC = lc.remboursements.map((r) => {
                    const factureLiee = r.facturation_id ? lc.facturations.find((f) => f.id === r.facturation_id) : null
                    return [r.date_reglement, libelleSource(r), factureLiee ? (factureLiee.reference || 'Sans n°') : '', r.reference || '', r.montant]
                  })
                  const exporterPdfRembLC = () => exporterPDF(`${base}_reglements.pdf`, `Règlements reçus — ${lc.reference}`, [{ entetes: entetesRembLC, lignes: lignesRembLC.map((l) => l.map((v, i) => (i === 0 ? formaterDate(v) : i === 4 ? formaterMontant(v) : v))) }])
                  const exporterExcelRembLC = () => exporterExcel(`${base}_reglements.xlsx`, [{ nom: 'Règlements', entetes: entetesRembLC, lignes: lignesRembLC }])
                  const exporterCsvRembLC = () => exporterCsv(`${base}_reglements.csv`, entetesRembLC, lignesRembLC)

                  return (
                  <div style={{ borderTop: '1px solid var(--bordure)', padding: '4px 20px 18px' }}>
                    {lc.notes && <div style={{ fontSize: 13, color: 'var(--encre-doux)', margin: '12px 0' }}>{lc.notes}</div>}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}>
                      <BoutonsExport onPdf={exporterPdfSoldeLC} onExcel={exporterExcelSoldeLC} onCsv={exporterCsvSoldeLC} />
                    </div>
                    <div className="tableau-impression" style={{ overflowX: 'auto', margin: '6px 0 14px' }}>
                      <table>
                        <thead>
                          <tr style={{ background: 'var(--marque-vert-profond)' }}>
                            <th style={{ color: 'white' }}>Clients</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Facturé</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Payé</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Solde</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr>
                            <td>Marketeurs</td>
                            <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(lc.totalFactureMarketeurs)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(lc.totalMarketeurs)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: lc.soldeMarketeurs > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(lc.soldeMarketeurs)}</td>
                          </tr>
                          <tr>
                            <td>MINFI (manque à gagner)</td>
                            <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(lc.totalFactureMinfi)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(lc.totalMinfi)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: lc.soldeMinfi > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(lc.soldeMinfi)}</td>
                          </tr>
                          <tr>
                            <td>CSPH (manque à gagner GPL)</td>
                            <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(lc.totalFactureCsph)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(lc.totalCsph)}</td>
                            <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: lc.soldeCsph > 0 ? 'var(--danger)' : 'var(--succes)' }}>{formaterMontant(lc.soldeCsph)}</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '18px 0 8px' }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>Facturation</div>
                      <BoutonsExport onPdf={exporterPdfFactLC} onExcel={exporterExcelFactLC} onCsv={exporterCsvFactLC} />
                    </div>
                    <div className="tableau-impression" style={{ overflowX: 'auto' }}>
                      <table>
                        <thead>
                          <tr style={{ background: '#8A6407' }}>
                            <th style={{ color: 'white' }}>Date facture</th>
                            <th style={{ color: 'white' }}>Échéance</th>
                            <th style={{ color: 'white' }}>Clients</th>
                            <th style={{ color: 'white' }}>N° facture</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Montant</th>
                            <th style={{ color: 'white' }}>Statut</th>
                            {peutSaisir && <th style={{ color: 'white' }}></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {lc.facturations.map((f) => {
                            const enRetard = f.date_echeance && f.date_echeance < aujourdHui() && f.reste > 0
                            return (
                              <tr key={f.id}>
                                <td>{formaterDate(f.date_facturation)}</td>
                                <td style={{ color: enRetard ? 'var(--danger)' : 'var(--encre)', fontWeight: enRetard ? 600 : 400 }}>
                                  {f.date_echeance ? formaterDate(f.date_echeance) : '—'}
                                  {enRetard && <span style={{ marginLeft: 6, fontSize: 10.5, padding: '2px 6px', borderRadius: 20, fontWeight: 600, background: 'var(--danger-fond)', color: 'var(--danger)' }}>En retard</span>}
                                </td>
                                <td>
                                  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: f.categorie_source === 'minfi' ? 'var(--marque-jaune-fond)' : f.categorie_source === 'csph' ? '#EDEDF2' : 'var(--succes-fond)', color: f.categorie_source === 'minfi' ? '#8A6407' : f.categorie_source === 'csph' ? '#454A6B' : 'var(--succes)' }}>
                                    {libelleSource(f)}
                                  </span>
                                </td>
                                <td style={{ color: 'var(--encre-doux)' }}>{f.reference || '—'}</td>
                                <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(f.montant)}</td>
                                <td>
                                  {f.reste <= 0 ? (
                                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: 'var(--succes-fond)', color: 'var(--succes)' }}>Soldée</span>
                                  ) : f.paye > 0 ? (
                                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: 'var(--marque-jaune-fond)', color: '#8A6407' }}>Partielle · reste {formaterMontant(f.reste)}</span>
                                  ) : (
                                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: '#EDEDF2', color: '#454A6B' }}>Impayée</span>
                                  )}
                                </td>
                                {peutSaisir && (
                                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                    <button onClick={() => ouvrirModificationFacturation(lc, f)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}>Modifier</button>
                                    <button onClick={() => supprimerFacturation(f.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12 }}>Retirer</button>
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                          {lc.facturations.length === 0 && (
                            <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 16 }}>Aucune facturation enregistrée.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {peutSaisir && saisieFact._modifId && (
                      <div className="no-print" style={{ fontSize: 12.5, color: '#8A6407', marginTop: 12 }}>Modification d'une facturation existante.</div>
                    )}
                    {peutSaisir && (
                      <div className="no-print" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                        <select value={saisieFact.categorie_source}
                          onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, categorie_source: e.target.value, source_libre: e.target.value === 'marketeur' ? 'Total' : '' } }))}
                          style={{ width: 130 }}>
                          <option value="marketeur">Marketeur</option>
                          <option value="minfi">MINFI</option>
                          <option value="csph">CSPH</option>
                        </select>
                        {saisieFact.categorie_source === 'marketeur' && (
                          <input list={`marketeurs-fact-${lc.id}`} value={saisieFact.source_libre}
                            onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, source_libre: e.target.value } }))}
                            placeholder="Nom du marketeur" style={{ width: 150 }} />
                        )}
                        <datalist id={`marketeurs-fact-${lc.id}`}>
                          {marketeursConnus.map((m) => <option key={m} value={m} />)}
                        </datalist>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 12, color: 'var(--encre-doux)' }}>
                          Date facture
                          <input type="date" value={saisieFact.date_facturation}
                            onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, date_facturation: e.target.value } }))}
                            style={{ width: 155 }} />
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0, fontSize: 12, color: 'var(--encre-doux)' }}>
                          Échéance
                          <input type="date" value={saisieFact.date_echeance}
                            onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, date_echeance: e.target.value } }))}
                            style={{ width: 155 }} />
                        </label>
                        <input type="number" step="1" placeholder="Montant"
                          value={saisieFact.montant}
                          onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, montant: e.target.value } }))} />
                        <input placeholder="N° de facture (optionnel)"
                          value={saisieFact.reference}
                          onChange={(e) => setAjoutFact((a) => ({ ...a, [lc.id]: { ...saisieFact, reference: e.target.value } }))}
                          style={{ width: 170 }} />
                        <button onClick={() => ajouterFacturation(lc.id)} className="btn btn-fantome">{saisieFact._modifId ? 'Enregistrer' : '+ Ajouter'}</button>
                        {saisieFact._modifId && (
                          <button onClick={() => annulerModificationFacturation(lc.id)} className="btn btn-fantome">Annuler</button>
                        )}
                      </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '22px 0 8px' }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>Règlements reçus</div>
                      <BoutonsExport onPdf={exporterPdfRembLC} onExcel={exporterExcelRembLC} onCsv={exporterCsvRembLC} />
                    </div>
                    <div className="tableau-impression" style={{ overflowX: 'auto' }}>
                      <table>
                        <thead>
                          <tr style={{ background: 'var(--marque-vert-profond)' }}>
                            <th style={{ color: 'white' }}>Date</th>
                            <th style={{ color: 'white' }}>Clients</th>
                            <th style={{ color: 'white' }}>Facture réglée</th>
                            <th style={{ color: 'white' }}>Référence</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Montant</th>
                            {peutSaisir && <th style={{ color: 'white' }}></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {lc.remboursements.map((r) => {
                            const factureLiee = r.facturation_id ? lc.facturations.find((f) => f.id === r.facturation_id) : null
                            return (
                              <tr key={r.id}>
                                <td>{formaterDate(r.date_reglement)}</td>
                                <td>
                                  <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 20, fontWeight: 600, background: r.categorie_source === 'minfi' ? 'var(--marque-jaune-fond)' : r.categorie_source === 'csph' ? '#EDEDF2' : 'var(--succes-fond)', color: r.categorie_source === 'minfi' ? '#8A6407' : r.categorie_source === 'csph' ? '#454A6B' : 'var(--succes)' }}>
                                    {libelleSource(r)}
                                  </span>
                                </td>
                                <td style={{ color: 'var(--encre-doux)' }}>{factureLiee ? (factureLiee.reference || 'Sans n°') : '—'}</td>
                                <td style={{ color: 'var(--encre-doux)' }}>{r.reference || '—'}</td>
                                <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(r.montant)}</td>
                                {peutSaisir && (
                                  <td style={{ textAlign: 'right' }}>
                                    <button onClick={() => supprimerRemboursement(r.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12 }}>Retirer</button>
                                  </td>
                                )}
                              </tr>
                            )
                          })}
                          {lc.remboursements.length === 0 && (
                            <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 16 }}>Aucun remboursement enregistré.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {peutSaisir && (() => {
                      const facturesPourSource = lc.facturations.filter((f) =>
                        f.categorie_source === saisieRemb.categorie_source &&
                        (saisieRemb.categorie_source !== 'marketeur' || f.source_libre === saisieRemb.source_libre) &&
                        f.reste > 0
                      )
                      return (
                        <div className="no-print" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                          <select value={saisieRemb.categorie_source}
                            onChange={(e) => setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, categorie_source: e.target.value, source_libre: e.target.value === 'marketeur' ? 'Total' : '', facturation_id: '' } }))}
                            style={{ width: 130 }}>
                            <option value="marketeur">Marketeur</option>
                            <option value="minfi">MINFI</option>
                            <option value="csph">CSPH</option>
                          </select>
                          {saisieRemb.categorie_source === 'marketeur' && (
                            <input list={`marketeurs-${lc.id}`} value={saisieRemb.source_libre}
                              onChange={(e) => setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, source_libre: e.target.value, facturation_id: '' } }))}
                              placeholder="Nom du marketeur" style={{ width: 150 }} />
                          )}
                          <datalist id={`marketeurs-${lc.id}`}>
                            {marketeursConnus.map((m) => <option key={m} value={m} />)}
                          </datalist>
                          <select value={saisieRemb.facturation_id}
                            onChange={(e) => {
                              const factureId = e.target.value
                              const facture = facturesPourSource.find((f) => f.id === factureId)
                              setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, facturation_id: factureId, montant: facture ? facture.reste : saisieRemb.montant } }))
                            }}
                            style={{ width: 230 }}>
                            <option value="">{facturesPourSource.length === 0 ? 'Aucune facture en attente' : 'Aucune facture spécifique'}</option>
                            {facturesPourSource.map((f) => (
                              <option key={f.id} value={f.id}>{f.reference || 'Sans n°'} — reste {formaterMontant(f.reste)}</option>
                            ))}
                          </select>
                          <input type="date" value={saisieRemb.date_reglement}
                            onChange={(e) => setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, date_reglement: e.target.value } }))}
                            style={{ width: 155 }} />
                          <input type="number" step="1" placeholder="Montant (intégral ou partiel)"
                            value={saisieRemb.montant}
                            onChange={(e) => setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, montant: e.target.value } }))} />
                          <input placeholder="Référence (optionnel)"
                            value={saisieRemb.reference}
                            onChange={(e) => setAjoutRemb((a) => ({ ...a, [lc.id]: { ...saisieRemb, reference: e.target.value } }))} />
                          <button onClick={() => ajouterRemboursement(lc.id)} className="btn btn-fantome">+ Ajouter</button>
                        </div>
                      )
                    })()}
                  </div>
                  )
                })()}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function BoutonsExport({ onPdf, onExcel, onCsv }) {
  return (
    <div className="no-print" style={{ display: 'flex', gap: 6 }}>
      <button onClick={onPdf} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 11.5 }}>PDF</button>
      <button onClick={onExcel} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 11.5 }}>Excel</button>
      <button onClick={onCsv} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 11.5 }}>CSV</button>
    </div>
  )
}
