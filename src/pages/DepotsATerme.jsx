import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF, dateEnChaine } from '../lib/format'

const VIDE = { nom: '', compte_id: '', montant_place: '', taux_interet: '', date_placement: aujourdHui(), duree_jours: '90', renouvellement_auto: false, notes: '' }
const LIBELLES_STATUT = { actif: 'Actif', echu: 'Échu', renouvele: 'Renouvelé', retire: 'Retiré' }

// Intérêt simple, méthode standard des DAT : montant × taux annuel × jours/365.
const calculerInteret = (montant, tauxAnnuel, jours) => (Number(montant) || 0) * (Number(tauxAnnuel) || 0) / 100 * (Number(jours) || 0) / 365

export default function DepotsATerme() {
  const { peutModifier } = useAuth()
  const [comptes, setComptes] = useState([])
  const [depots, setDepots] = useState([])
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [form, setForm] = useState(VIDE)
  const [erreur, setErreur] = useState('')
  const [filtreStatut, setFiltreStatut] = useState('actif')

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: d }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      supabase.from('depots_terme').select('*, comptes(nom)').order('date_placement', { ascending: false })
    ])
    setComptes(c || [])
    setDepots(d || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const dateEcheance = (datePlacement, dureeJours) => {
    if (!datePlacement || !dureeJours) return null
    const [a, m, j] = datePlacement.split('-').map(Number)
    const d = new Date(a, m - 1, j + Number(dureeJours))
    return dateEnChaine(d)
  }

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!form.nom.trim() || !(Number(form.montant_place) > 0) || !form.date_placement || !(Number(form.duree_jours) > 0)) {
      setErreur('Renseignez au moins le nom, le montant placé, la date de placement et la durée.')
      return
    }
    const donnees = {
      nom: form.nom.trim(), compte_id: form.compte_id || null, montant_place: Number(form.montant_place),
      taux_interet: Number(form.taux_interet) || 0, date_placement: form.date_placement,
      duree_jours: Number(form.duree_jours), renouvellement_auto: form.renouvellement_auto, notes: form.notes || null
    }
    const { error } = modificationId
      ? await supabase.from('depots_terme').update(donnees).eq('id', modificationId)
      : await supabase.from('depots_terme').insert(donnees)
    if (error) { setErreur(error.message); return }
    annulerFormulaire()
    charger()
  }

  const ouvrirModification = (d) => {
    setForm({
      nom: d.nom, compte_id: d.compte_id || '', montant_place: d.montant_place, taux_interet: d.taux_interet,
      date_placement: d.date_placement, duree_jours: d.duree_jours, renouvellement_auto: d.renouvellement_auto, notes: d.notes || ''
    })
    setModificationId(d.id)
    setErreur('')
    setFormulaireOuvert(true)
  }
  const annulerFormulaire = () => { setForm(VIDE); setModificationId(null); setFormulaireOuvert(false); setErreur('') }

  const changerStatut = async (id, statut) => { await supabase.from('depots_terme').update({ statut }).eq('id', id); charger() }
  const supprimer = async (id) => {
    if (!confirm('Supprimer ce dépôt à terme ?')) return
    const { error } = await supabase.from('depots_terme').delete().eq('id', id)
    if (error) alert(error.message)
    charger()
  }

  const depotsAvecCalculs = useMemo(() => depots.map((d) => ({
    ...d,
    date_echeance: dateEcheance(d.date_placement, d.duree_jours),
    interet_prevu: calculerInteret(d.montant_place, d.taux_interet, d.duree_jours)
  })), [depots])

  const depotsFiltres = useMemo(
    () => depotsAvecCalculs.filter((d) => filtreStatut === 'toutes' || d.statut === filtreStatut),
    [depotsAvecCalculs, filtreStatut]
  )

  const totaux = useMemo(() => {
    const actifs = depotsAvecCalculs.filter((d) => d.statut === 'actif')
    return {
      montantPlace: actifs.reduce((s, d) => s + Number(d.montant_place), 0),
      interetsPrevus: actifs.reduce((s, d) => s + d.interet_prevu, 0),
      nbActifs: actifs.length
    }
  }, [depotsAvecCalculs])

  const entetesExport = ['Nom', 'Banque', 'Montant placé', 'Taux', 'Date placement', 'Durée (j)', "Date d'échéance", 'Intérêt prévu', 'Statut']
  const lignesExport = depotsFiltres.map((d) => [
    d.nom, d.comptes?.nom || '', d.montant_place, `${d.taux_interet}%`, d.date_placement, d.duree_jours, d.date_echeance || '', Math.round(d.interet_prevu), LIBELLES_STATUT[d.statut]
  ])
  const exporterPdfHandler = () => exporterPDF('depots_a_terme.pdf', 'Suivi des dépôts à terme', [{ entetes: entetesExport, lignes: lignesExport.map((l) => l.map((v, i) => (i === 2 || i === 7 ? formaterMontant(v) : v))) }])
  const exporterExcelHandler = () => exporterExcel('depots_a_terme.xlsx', [{ nom: 'Dépôts à terme', entetes: entetesExport, lignes: lignesExport }])
  const exporterCsvHandler = () => exporterCsv('depots_a_terme.csv', entetesExport, lignesExport)

  if (chargement) return <div style={{ color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Dépôts à terme</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Suivi des placements bancaires et de leurs intérêts</div>
        </div>
        {peutModifier && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouveau dépôt'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-vert-profond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Montant total placé (actifs)</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.montantPlace)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: '#8A6407', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Intérêts prévus à échéance</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.interetsPrevus)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: 'var(--gris-clair-fond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'var(--encre-doux)', marginBottom: 5 }}>Dépôts actifs</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'var(--encre)', fontWeight: 600 }}>{totaux.nbActifs}</div>
        </div>
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '0 0 16px' }}>
        <button onClick={exporterPdfHandler} className="btn btn-fantome">Exporter PDF</button>
        <button onClick={exporterExcelHandler} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={exporterCsvHandler} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      {formulaireOuvert && peutModifier && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24 }}>
          {modificationId && <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 14 }}>Modification d'un dépôt existant.</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Nom / référence du dépôt</label>
              <input required value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} placeholder="Ex. DAT AFG Bank — septembre 2026" />
            </div>
            <div>
              <label>Banque</label>
              <select value={form.compte_id} onChange={(e) => setForm({ ...form, compte_id: e.target.value })}>
                <option value="">Non spécifiée</option>
                {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div>
              <label>Montant placé (FCFA)</label>
              <input type="number" step="1" min="1" required value={form.montant_place} onChange={(e) => setForm({ ...form, montant_place: e.target.value })} />
            </div>
            <div>
              <label>Taux d'intérêt annuel (%)</label>
              <input type="number" step="0.01" value={form.taux_interet} onChange={(e) => setForm({ ...form, taux_interet: e.target.value })} />
            </div>
            <div>
              <label>Date de placement</label>
              <input type="date" required value={form.date_placement} onChange={(e) => setForm({ ...form, date_placement: e.target.value })} />
            </div>
            <div>
              <label>Durée (jours)</label>
              <input type="number" step="1" min="1" required value={form.duree_jours} onChange={(e) => setForm({ ...form, duree_jours: e.target.value })} placeholder="Ex. 90" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 22 }}>
              <input type="checkbox" id="renouv" checked={form.renouvellement_auto} onChange={(e) => setForm({ ...form, renouvellement_auto: e.target.checked })} style={{ width: 'auto' }} />
              <label htmlFor="renouv" style={{ margin: 0 }}>Renouvellement automatique</label>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Notes (optionnel)</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--encre-doux)', marginBottom: 14 }}>
            Date d'échéance et intérêt prévu calculés automatiquement (intérêt simple : montant × taux × jours/365).
          </div>
          <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
            {modificationId ? 'Enregistrer les modifications' : 'Enregistrer le dépôt'}
          </button>
          {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginTop: 10 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['actif', 'Actifs'], ['toutes', 'Tous'], ['echu', 'Échus'], ['renouvele', 'Renouvelés'], ['retire', 'Retirés']].map(([v, l]) => (
          <button key={v} onClick={() => setFiltreStatut(v)} className="btn"
            style={{ background: filtreStatut === v ? 'var(--encre)' : 'transparent', color: filtreStatut === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      <div className="carte" style={{ overflow: 'hidden' }}>
        {depotsFiltres.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucun dépôt pour ce filtre.</div>
        ) : (
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%' }}>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Dépôt</th>
                  <th style={{ color: 'white' }}>Banque</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Montant placé</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Taux</th>
                  <th style={{ color: 'white' }}>Placement</th>
                  <th style={{ color: 'white' }}>Échéance</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Intérêt prévu</th>
                  <th style={{ color: 'white' }}>Statut</th>
                  {peutModifier && <th style={{ color: 'white' }}></th>}
                </tr>
              </thead>
              <tbody>
                {depotsFiltres.map((d) => {
                  const echu = d.statut === 'actif' && d.date_echeance && d.date_echeance <= aujourdHui()
                  return (
                    <tr key={d.id} style={{ background: echu ? 'var(--marque-jaune-fond)' : 'transparent' }}>
                      <td style={{ fontWeight: 600 }}>{d.nom}</td>
                      <td>{d.comptes?.nom || '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(d.montant_place)}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{d.taux_interet}%</td>
                      <td>{formaterDate(d.date_placement)}</td>
                      <td style={{ color: echu ? '#8A6407' : 'inherit', fontWeight: echu ? 600 : 400 }}>{d.date_echeance ? formaterDate(d.date_echeance) : '—'}{echu && ' (échu)'}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: '#8A6407', fontWeight: 600 }}>{formaterMontant(d.interet_prevu)}</td>
                      <td>
                        {peutModifier ? (
                          <select value={d.statut} onChange={(e) => changerStatut(d.id, e.target.value)} style={{ width: 115, color: d.statut === 'actif' ? 'var(--succes)' : 'inherit', fontWeight: 600 }}>
                            {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        ) : LIBELLES_STATUT[d.statut]}
                      </td>
                      {peutModifier && (
                        <td className="no-print" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button onClick={() => ouvrirModification(d)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}>Modifier</button>
                          <button onClick={() => supprimer(d.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, color: 'var(--danger)', borderColor: 'var(--danger)' }}>Supprimer</button>
                        </td>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
