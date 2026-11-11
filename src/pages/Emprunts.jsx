import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF, dateEnChaine } from '../lib/format'

const VIDE_ENTETE = { nom: '', compte_id: '', montant_initial: '', taux_interet: '', date_debut: aujourdHui(), duree_mois: '', notes: '' }
const LIBELLES_STATUT = { prevu: 'Prévu', paye: 'Payé', annule: 'Annulé' }

export default function Emprunts() {
  const { peutModifier } = useAuth()
  const [comptes, setComptes] = useState([])
  const [emprunts, setEmprunts] = useState([])
  const [echeancesParEmprunt, setEcheancesParEmprunt] = useState({})
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [entete, setEntete] = useState(VIDE_ENTETE)
  const [erreur, setErreur] = useState('')
  const [ouvert, setOuvert] = useState({})
  const [filtreStatut, setFiltreStatut] = useState('actifs')
  const [ajoutEcheance, setAjoutEcheance] = useState({})

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: emp }, { data: ech }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      supabase.from('emprunts').select('*, comptes(nom)').order('created_at', { ascending: false }),
      supabase.from('emprunts_echeances').select('*').order('date_echeance', { ascending: true })
    ])
    setComptes(c || [])
    setEmprunts(emp || [])
    const groupe = {}
    ;(ech || []).forEach((e) => {
      if (!groupe[e.emprunt_id]) groupe[e.emprunt_id] = []
      groupe[e.emprunt_id].push(e)
    })
    setEcheancesParEmprunt(groupe)
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  // Génère un échéancier à MENSUALITÉ FIXE (comme le tableau d'amortissement
  // bancaire) : intérêts calculés en ACT/360 (taux annuel × jours réels de la
  // période / 360, sur le solde restant dû), TVA de 19,25 % sur les intérêts,
  // et une mensualité constante (capital + intérêts + TVA) trouvée par
  // résolution numérique pour que le solde atteigne exactement 0 en fin de
  // durée — reproduit à l'identique la méthode utilisée par les banques
  // (vérifié au franc près sur un relevé Banque Atlantique / AFG Bank).
  // "montant_interet" inclut la TVA (pas de colonne séparée dans le modèle
  // de données) pour que capital + intérêts = mensualité totale.
  const TAUX_TVA = 0.1925

  const genererEcheancier = (montantInitial, tauxAnnuel, dateDebut, dureeMois) => {
    const taux = (Number(tauxAnnuel) || 0) / 100
    const [annee, mois, jour] = dateDebut.split('-').map(Number)
    const dateInitiale = new Date(annee, mois - 1, jour)
    const dates = Array.from({ length: dureeMois }, (_, i) => new Date(annee, mois - 1 + i + 1, jour))

    // Pas de taux renseigné : capital constant, sans intérêts.
    if (taux === 0) {
      const capitalMensuel = montantInitial / dureeMois
      return dates.map((d) => ({ date_echeance: dateEnChaine(d), montant_capital: Math.round(capitalMensuel), montant_interet: 0 }))
    }

    const simuler = (mensualite) => {
      let encours = montantInitial
      let precedente = dateInitiale
      const lignes = dates.map((d) => {
        const jours = Math.round((d - precedente) / 86400000)
        const interet = encours * taux * jours / 360
        const tva = interet * TAUX_TVA
        const capital = mensualite - interet - tva
        encours -= capital
        precedente = d
        return { date_echeance: dateEnChaine(d), montant_capital: Math.round(capital), montant_interet: Math.round(interet + tva) }
      })
      return { encoursFinal: encours, lignes }
    }

    // Résolution par dichotomie de la mensualité fixe qui ramène le solde à 0.
    let bas = 0, haut = montantInitial * 2
    for (let iteration = 0; iteration < 100; iteration++) {
      const milieu = (bas + haut) / 2
      if (simuler(milieu).encoursFinal > 0) bas = milieu; else haut = milieu
    }
    return simuler((bas + haut) / 2).lignes
  }

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!entete.nom.trim() || !(Number(entete.montant_initial) > 0) || !entete.date_debut) {
      setErreur('Renseignez au moins le nom, le montant initial et la date de début.')
      return
    }

    const { data: nouvelEmprunt, error } = await supabase.from('emprunts').insert({
      nom: entete.nom.trim(),
      compte_id: entete.compte_id || null,
      montant_initial: Number(entete.montant_initial),
      taux_interet: entete.taux_interet === '' ? null : Number(entete.taux_interet),
      date_debut: entete.date_debut,
      duree_mois: entete.duree_mois === '' ? null : Number(entete.duree_mois),
      notes: entete.notes || null
    }).select().single()

    if (error) { setErreur(error.message); return }

    if (Number(entete.duree_mois) > 0) {
      const echeances = genererEcheancier(Number(entete.montant_initial), entete.taux_interet, entete.date_debut, Number(entete.duree_mois))
      const { error: erreurEcheances } = await supabase.from('emprunts_echeances').insert(
        echeances.map((ec) => ({ emprunt_id: nouvelEmprunt.id, ...ec }))
      )
      if (erreurEcheances) { setErreur(erreurEcheances.message); return }
    }

    setEntete(VIDE_ENTETE)
    setFormulaireOuvert(false)
    charger()
  }

  const ajouterEcheanceAEmprunt = async (empruntId) => {
    const saisie = ajoutEcheance[empruntId]
    if (!saisie?.date_echeance || !((Number(saisie?.montant_capital) || 0) + (Number(saisie?.montant_interet) || 0) > 0)) return
    const { error } = await supabase.from('emprunts_echeances').insert({
      emprunt_id: empruntId, date_echeance: saisie.date_echeance,
      montant_capital: Number(saisie.montant_capital) || 0, montant_interet: Number(saisie.montant_interet) || 0
    })
    if (error) alert(error.message)
    else { setAjoutEcheance((a) => ({ ...a, [empruntId]: { date_echeance: aujourdHui(), montant_capital: '', montant_interet: '' } })); charger() }
  }

  const changerStatutEcheance = async (id, statut) => { await supabase.from('emprunts_echeances').update({ statut }).eq('id', id); charger() }
  const supprimerEcheance = async (id) => {
    if (!confirm('Supprimer cette échéance ?')) return
    await supabase.from('emprunts_echeances').delete().eq('id', id)
    charger()
  }
  const regenererEcheancier = async (emp) => {
    if (!emp.taux_interet || !emp.duree_mois) {
      alert("Ce prêt n'a pas de taux ou de durée renseignés — impossible de régénérer automatiquement.")
      return
    }
    if (!confirm(`Remplacer les ${emp.echeances.length} échéance(s) actuelles de « ${emp.nom} » par un échéancier à mensualité fixe ? Les échéances déjà marquées « Payé » seront aussi recalculées.`)) return
    const idsAsupprimer = emp.echeances.map((e) => e.id)
    if (idsAsupprimer.length > 0) {
      const { error: erreurSuppr } = await supabase.from('emprunts_echeances').delete().in('id', idsAsupprimer)
      if (erreurSuppr) { alert(erreurSuppr.message); return }
    }
    const nouvelles = genererEcheancier(Number(emp.montant_initial), emp.taux_interet, emp.date_debut, Number(emp.duree_mois))
    const { error } = await supabase.from('emprunts_echeances').insert(nouvelles.map((ec) => ({ emprunt_id: emp.id, ...ec })))
    if (error) alert(error.message)
    charger()
  }

  const desactiverEmprunt = async (id) => { await supabase.from('emprunts').update({ actif: false }).eq('id', id); charger() }
  const reactiverEmprunt = async (id) => { await supabase.from('emprunts').update({ actif: true }).eq('id', id); charger() }
  const supprimerEmprunt = async (id) => {
    if (!confirm("Supprimer définitivement cet emprunt et tout son échéancier ?")) return
    const { error } = await supabase.from('emprunts').delete().eq('id', id)
    if (error) alert(error.message)
    charger()
  }

  const empruntsAvecSuivi = useMemo(() => emprunts.map((emp) => {
    const echeances = echeancesParEmprunt[emp.id] || []
    const capitalRembourse = echeances.filter((e) => e.statut === 'paye').reduce((s, e) => s + Number(e.montant_capital), 0)
    const interetTotal = echeances.reduce((s, e) => s + Number(e.montant_interet), 0)
    const capitalRestant = Number(emp.montant_initial) - capitalRembourse
    const prochaine = echeances.filter((e) => e.statut === 'prevu').sort((a, b) => a.date_echeance.localeCompare(b.date_echeance))[0]
    return { ...emp, echeances, capitalRembourse, interetTotal, capitalRestant, prochaine }
  }), [emprunts, echeancesParEmprunt])

  const empruntsFiltres = useMemo(
    () => empruntsAvecSuivi.filter((e) => filtreStatut === 'tous' || (filtreStatut === 'actifs' ? e.actif : !e.actif)),
    [empruntsAvecSuivi, filtreStatut]
  )

  const totaux = useMemo(() => {
    const actifs = empruntsAvecSuivi.filter((e) => e.actif)
    return {
      montantInitial: actifs.reduce((s, e) => s + Number(e.montant_initial), 0),
      capitalRestant: actifs.reduce((s, e) => s + e.capitalRestant, 0),
      capitalRembourse: actifs.reduce((s, e) => s + e.capitalRembourse, 0)
    }
  }, [empruntsAvecSuivi])

  const exporterCSV = () => {
    const entetes = ['Emprunt', 'Compte', 'Date échéance', 'Capital', 'Intérêts', 'Total', 'Statut']
    const lignes = empruntsFiltres.flatMap((emp) => emp.echeances.map((e) => [
      emp.nom, emp.comptes?.nom || '', e.date_echeance, e.montant_capital, e.montant_interet, Number(e.montant_capital) + Number(e.montant_interet), e.statut
    ]))
    exporterCsv('emprunts_bancaires.csv', entetes, lignes)
  }
  const exporterXLSX = () => {
    const entetes = ['Emprunt', 'Compte', 'Date échéance', 'Capital', 'Intérêts', 'Total', 'Statut']
    const lignes = empruntsFiltres.flatMap((emp) => emp.echeances.map((e) => [
      emp.nom, emp.comptes?.nom || '', e.date_echeance, e.montant_capital, e.montant_interet, Number(e.montant_capital) + Number(e.montant_interet), e.statut
    ]))
    exporterExcel('emprunts_bancaires.xlsx', [{ nom: 'Emprunts', entetes, lignes }])
  }
  const exporterPdfHandler = () => {
    const entetes = ['Emprunt', 'Compte', 'Date échéance', 'Capital', 'Intérêts', 'Total', 'Statut']
    const lignes = empruntsFiltres.flatMap((emp) => emp.echeances.map((e) => [
      emp.nom, emp.comptes?.nom || '', formaterDate(e.date_echeance), formaterMontant(e.montant_capital), formaterMontant(e.montant_interet),
      formaterMontant(Number(e.montant_capital) + Number(e.montant_interet)), LIBELLES_STATUT[e.statut]
    ]))
    exporterPDF('emprunts_bancaires.pdf', 'Suivi des emprunts bancaires', [{ entetes, lignes }])
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Emprunts bancaires</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Suivi des emprunts contractés et de leur échéancier de remboursement</div>
        </div>
        {peutModifier && (
          <button className="btn btn-primaire" onClick={() => setFormulaireOuvert(!formulaireOuvert)}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvel emprunt'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-vert-profond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Total emprunté (emprunts actifs)</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.montantInitial)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: 'var(--succes)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Capital remboursé</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.capitalRembourse)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-rouge)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Capital restant dû</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.capitalRestant)}</div>
        </div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '0 0 16px' }}>
        <button onClick={exporterPdfHandler} className="btn btn-fantome">Exporter PDF</button>
        <button onClick={exporterXLSX} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={exporterCSV} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      {formulaireOuvert && peutModifier && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Nom de l'emprunt</label>
              <input required value={entete.nom} onChange={(e) => setEntete({ ...entete, nom: e.target.value })} placeholder="Ex. Crédit moyen terme AFG Bank — investissement 2026" />
            </div>
            <div>
              <label>Compte concerné (optionnel)</label>
              <select value={entete.compte_id} onChange={(e) => setEntete({ ...entete, compte_id: e.target.value })}>
                <option value="">Non spécifié</option>
                {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div>
              <label>Montant initial (FCFA)</label>
              <input type="number" step="1" min="1" required value={entete.montant_initial} onChange={(e) => setEntete({ ...entete, montant_initial: e.target.value })} />
            </div>
            <div>
              <label>Taux d'intérêt annuel (%, optionnel)</label>
              <input type="number" step="0.01" value={entete.taux_interet} onChange={(e) => setEntete({ ...entete, taux_interet: e.target.value })} placeholder="Ex. 8.5" />
            </div>
            <div>
              <label>Date de début</label>
              <input type="date" required value={entete.date_debut} onChange={(e) => setEntete({ ...entete, date_debut: e.target.value })} />
            </div>
            <div>
              <label>Durée (mois, optionnel)</label>
              <input type="number" step="1" min="1" value={entete.duree_mois} onChange={(e) => setEntete({ ...entete, duree_mois: e.target.value })} placeholder="Ex. 36" />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Notes (optionnel)</label>
              <textarea rows={2} value={entete.notes} onChange={(e) => setEntete({ ...entete, notes: e.target.value })} placeholder="Référence contrat, garanties…" />
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--encre-doux)', marginBottom: 14 }}>
            Si vous renseignez une durée, un échéancier mensuel est généré automatiquement — mensualité fixe (capital + intérêts, TVA 19,25 % incluse), intérêts calculés en ACT/360 sur le solde restant dû, comme sur un tableau d'amortissement bancaire —
            vous pourrez ensuite l'ajuster échéance par échéance. Sans durée, ajoutez les échéances manuellement après création.
          </div>
          <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>Enregistrer l'emprunt</button>
          {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginTop: 10 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['actifs', 'Actifs'], ['tous', 'Tous'], ['soldes', 'Soldés / désactivés']].map(([v, l]) => (
          <button key={v} onClick={() => setFiltreStatut(v)} className="btn"
            style={{ background: filtreStatut === v ? 'var(--encre)' : 'transparent', color: filtreStatut === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      {!chargement && empruntsFiltres.length > 0 && (
        <div className="carte" style={{ overflow: 'hidden', marginBottom: 20 }}>
          <div style={{ padding: '16px 20px 4px' }}>
            <h3 style={{ fontSize: 15 }}>Tableau récapitulatif des emprunts</h3>
          </div>
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%' }}>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Emprunt</th>
                  <th style={{ color: 'white' }}>Banque</th>
                  <th style={{ color: 'white' }}>Date début</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Montant initial</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Taux</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Durée</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Mensualité</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Capital remboursé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Capital restant</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>% remboursé</th>
                  <th style={{ color: 'white' }}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {empruntsFiltres.map((emp) => {
                  const mensualite = emp.echeances.length > 0 ? Number(emp.echeances[0].montant_capital) + Number(emp.echeances[0].montant_interet) : null
                  const pourcentage = emp.montant_initial > 0 ? Math.round((emp.capitalRembourse / emp.montant_initial) * 100) : 0
                  return (
                    <tr key={emp.id} style={{ opacity: emp.actif ? 1 : 0.6 }}>
                      <td style={{ fontWeight: 600 }}>{emp.nom}</td>
                      <td>{emp.comptes?.nom || '—'}</td>
                      <td>{formaterDate(emp.date_debut)}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(emp.montant_initial)}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{emp.taux_interet != null ? `${emp.taux_interet}%` : '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{emp.duree_mois ? `${emp.duree_mois} mois` : '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: '#8A6407' }}>{mensualite ? formaterMontant(mensualite) : '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(emp.capitalRembourse)}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600, color: 'var(--danger)' }}>{formaterMontant(emp.capitalRestant)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: pourcentage >= 100 ? 'var(--succes-fond)' : pourcentage >= 50 ? 'var(--marque-jaune-fond)' : '#FDEDEF', color: pourcentage >= 100 ? 'var(--succes)' : pourcentage >= 50 ? '#8A6407' : 'var(--danger)' }}>
                          {pourcentage}%
                        </span>
                      </td>
                      <td>
                        <span style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 20, fontSize: 12, fontWeight: 600, background: emp.actif ? 'var(--succes-fond)' : '#EFEEE8', color: emp.actif ? 'var(--succes)' : 'var(--encre-doux)' }}>
                          {emp.actif ? 'Actif' : 'Désactivé'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
                <tr style={{ background: '#FAF9F5', fontWeight: 700 }}>
                  <td colSpan={3}>Total</td>
                  <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(empruntsFiltres.reduce((s, e) => s + Number(e.montant_initial), 0))}</td>
                  <td colSpan={2}></td>
                  <td className="chiffre" style={{ textAlign: 'right', color: '#8A6407' }}>{formaterMontant(empruntsFiltres.reduce((s, e) => {
                    const m = e.echeances.length > 0 ? Number(e.echeances[0].montant_capital) + Number(e.echeances[0].montant_interet) : 0
                    return s + m
                  }, 0))}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{formaterMontant(empruntsFiltres.reduce((s, e) => s + e.capitalRembourse, 0))}</td>
                  <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{formaterMontant(empruntsFiltres.reduce((s, e) => s + e.capitalRestant, 0))}</td>
                  <td colSpan={2}></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      )}

      {chargement ? (
        <div className="carte" style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
      ) : empruntsFiltres.length === 0 ? (
        <div className="carte" style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucun emprunt enregistré pour ce filtre.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {empruntsFiltres.map((emp) => {
            const estOuvert = !!ouvert[emp.id]
            const progression = emp.montant_initial > 0 ? Math.min(100, Math.round((emp.capitalRembourse / emp.montant_initial) * 100)) : 0
            return (
              <div key={emp.id} className="carte carte-cliquable" style={{ opacity: emp.actif ? 1 : 0.6 }}>
                <div
                  onClick={() => setOuvert((o) => ({ ...o, [emp.id]: !o[emp.id] }))}
                  style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}
                >
                  <span style={{ fontSize: 12, color: 'var(--encre-doux)', width: 14 }}>{estOuvert ? '▾' : '▸'}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{emp.nom}{!emp.actif && <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--encre-doux)', fontWeight: 400 }}>(désactivé)</span>}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', display: 'flex', gap: 8, marginTop: 3, alignItems: 'center' }}>
                      {emp.comptes && <span>{emp.comptes.nom} ·</span>}
                      <span>Depuis le {formaterDate(emp.date_debut)}</span>
                      {emp.taux_interet != null && <span>· {emp.taux_interet}% /an</span>}
                      {emp.prochaine && <span>· Prochaine échéance : {formaterDate(emp.prochaine.date_echeance)}</span>}
                    </div>
                    <div className="barre-progression" style={{ height: 5, background: '#EFEEE8', borderRadius: 3, marginTop: 8, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${progression}%`, background: 'var(--succes)', borderRadius: 3 }} />
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="chiffre" style={{ fontWeight: 600 }}>{formaterMontant(emp.capitalRestant)}</div>
                    <div style={{ fontSize: 11.5, color: 'var(--encre-doux)' }}>restant sur {formaterMontant(emp.montant_initial)} ({progression}%)</div>
                  </div>
                  {peutModifier && (
                    <div onClick={(e) => e.stopPropagation()} style={{ display: 'flex', gap: 6 }}>
                      {emp.taux_interet != null && emp.duree_mois && (
                        <button onClick={() => regenererEcheancier(emp)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5 }} title="Recalcule l'échéancier avec la mensualité fixe (méthode bancaire)">
                          Régénérer l'échéancier
                        </button>
                      )}
                      {emp.actif ? (
                        <button onClick={() => desactiverEmprunt(emp.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5 }}>Désactiver</button>
                      ) : (
                        <button onClick={() => reactiverEmprunt(emp.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5 }}>Réactiver</button>
                      )}
                      <button onClick={() => supprimerEmprunt(emp.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                        Supprimer
                      </button>
                    </div>
                  )}
                </div>

                {estOuvert && (
                  <div style={{ borderTop: '1px solid var(--bordure)', padding: '4px 20px 18px' }}>
                    {emp.notes && <div style={{ fontSize: 13, color: 'var(--encre-doux)', margin: '12px 0' }}>{emp.notes}</div>}
                    <div className="tableau-impression" style={{ overflowX: 'auto' }}>
                      <table>
                        <thead>
                          <tr style={{ background: 'var(--marque-vert-profond)' }}>
                            <th style={{ color: 'white' }}>Échéance</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Capital</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Intérêts</th>
                            <th style={{ textAlign: 'right', color: 'white' }}>Total</th>
                            <th style={{ color: 'white' }}>Statut</th>
                            {peutModifier && <th></th>}
                          </tr>
                        </thead>
                        <tbody>
                          {emp.echeances.map((e) => (
                            <tr key={e.id} style={{ opacity: e.statut === 'annule' ? 0.5 : 1, background: e.statut === 'paye' ? 'var(--succes-fond)' : 'transparent' }}>
                              <td>{formaterDate(e.date_echeance)}</td>
                              <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(e.montant_capital)}</td>
                              <td className="chiffre" style={{ textAlign: 'right', color: '#8A6407' }}>{formaterMontant(e.montant_interet)}</td>
                              <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(Number(e.montant_capital) + Number(e.montant_interet))}</td>
                              <td>
                                {peutModifier ? (
                                  <select value={e.statut} onChange={(ev) => changerStatutEcheance(e.id, ev.target.value)} style={{ width: 110, color: e.statut === 'paye' ? 'var(--succes)' : e.statut === 'annule' ? 'var(--danger)' : 'inherit', fontWeight: e.statut === 'paye' ? 600 : 400 }}>
                                    {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                  </select>
                                ) : <span style={{ color: e.statut === 'paye' ? 'var(--succes)' : e.statut === 'annule' ? 'var(--danger)' : 'inherit', fontWeight: e.statut === 'paye' ? 600 : 400 }}>{LIBELLES_STATUT[e.statut]}</span>}
                              </td>
                              {peutModifier && (
                                <td style={{ textAlign: 'right' }}>
                                  <button onClick={() => supprimerEcheance(e.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12 }}>Retirer</button>
                                </td>
                              )}
                            </tr>
                          ))}
                          {emp.echeances.length === 0 && (
                            <tr><td colSpan={6} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 16 }}>Aucune échéance saisie.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {peutModifier && (
                      <div className="no-print" style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14, flexWrap: 'wrap' }}>
                        <input type="date" value={ajoutEcheance[emp.id]?.date_echeance || aujourdHui()}
                          onChange={(e) => setAjoutEcheance((a) => ({ ...a, [emp.id]: { ...a[emp.id], date_echeance: e.target.value } }))}
                          style={{ width: 160 }} />
                        <input type="number" step="1" placeholder="Capital"
                          value={ajoutEcheance[emp.id]?.montant_capital || ''}
                          onChange={(e) => setAjoutEcheance((a) => ({ ...a, [emp.id]: { ...a[emp.id], montant_capital: e.target.value } }))} />
                        <input type="number" step="1" placeholder="Intérêts"
                          value={ajoutEcheance[emp.id]?.montant_interet || ''}
                          onChange={(e) => setAjoutEcheance((a) => ({ ...a, [emp.id]: { ...a[emp.id], montant_interet: e.target.value } }))} />
                        <button onClick={() => ajouterEcheanceAEmprunt(emp.id)} className="btn btn-fantome">+ Ajouter une échéance</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
