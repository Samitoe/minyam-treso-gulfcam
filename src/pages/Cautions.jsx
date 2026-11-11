import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'

const VIDE = { nom: '', type_caution: 'soumission', compte_id: '', beneficiaire: '', montant: '', taux_commission: '', date_emission: aujourdHui(), date_echeance: '', objet: '', notes: '' }
const LIBELLES_TYPE = { soumission: 'Soumission', bonne_execution: 'Bonne exécution', restitution_avance: "Restitution d'avance", douane: 'Douane', autre: 'Autre' }
const LIBELLES_STATUT = { active: 'Active', levee: 'Levée', expiree: 'Expirée' }

export default function Cautions() {
  const { peutModifier } = useAuth()
  const [comptes, setComptes] = useState([])
  const [cautions, setCautions] = useState([])
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [form, setForm] = useState(VIDE)
  const [erreur, setErreur] = useState('')
  const [filtreStatut, setFiltreStatut] = useState('active')

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: ca }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      supabase.from('cautions').select('*, comptes(nom)').order('date_echeance', { ascending: true })
    ])
    setComptes(c || [])
    setCautions(ca || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!form.nom.trim() || !(Number(form.montant) > 0) || !form.date_emission) {
      setErreur('Renseignez au moins le nom, le montant et la date d\'émission.')
      return
    }
    const donnees = {
      nom: form.nom.trim(), type_caution: form.type_caution, compte_id: form.compte_id || null,
      beneficiaire: form.beneficiaire || null, montant: Number(form.montant),
      taux_commission: form.taux_commission === '' ? null : Number(form.taux_commission),
      date_emission: form.date_emission, date_echeance: form.date_echeance || null,
      objet: form.objet || null, notes: form.notes || null
    }
    const { error } = modificationId
      ? await supabase.from('cautions').update(donnees).eq('id', modificationId)
      : await supabase.from('cautions').insert(donnees)
    if (error) { setErreur(error.message); return }
    annulerFormulaire()
    charger()
  }

  const ouvrirModification = (c) => {
    setForm({
      nom: c.nom, type_caution: c.type_caution, compte_id: c.compte_id || '', beneficiaire: c.beneficiaire || '',
      montant: c.montant, taux_commission: c.taux_commission ?? '', date_emission: c.date_emission,
      date_echeance: c.date_echeance || '', objet: c.objet || '', notes: c.notes || ''
    })
    setModificationId(c.id)
    setErreur('')
    setFormulaireOuvert(true)
  }
  const annulerFormulaire = () => { setForm(VIDE); setModificationId(null); setFormulaireOuvert(false); setErreur('') }

  const changerStatut = async (id, statut) => { await supabase.from('cautions').update({ statut }).eq('id', id); charger() }
  const supprimer = async (id) => {
    if (!confirm('Supprimer cette caution ?')) return
    const { error } = await supabase.from('cautions').delete().eq('id', id)
    if (error) alert(error.message)
    charger()
  }

  const cautionsFiltrees = useMemo(
    () => cautions.filter((c) => filtreStatut === 'toutes' || c.statut === filtreStatut),
    [cautions, filtreStatut]
  )

  const totaux = useMemo(() => {
    const actives = cautions.filter((c) => c.statut === 'active')
    const aujourd = aujourdHui()
    const bientot = actives.filter((c) => c.date_echeance && c.date_echeance <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) && c.date_echeance >= aujourd)
    return { montantActif: actives.reduce((s, c) => s + Number(c.montant), 0), nbActives: actives.length, nbBientot: bientot.length }
  }, [cautions])

  const entetesExport = ['Nom', 'Type', 'Banque', 'Bénéficiaire', 'Montant', 'Taux commission', "Date d'émission", "Date d'échéance", 'Statut']
  const lignesExport = cautionsFiltrees.map((c) => [
    c.nom, LIBELLES_TYPE[c.type_caution], c.comptes?.nom || '', c.beneficiaire || '', c.montant,
    c.taux_commission != null ? `${c.taux_commission}%` : '', c.date_emission, c.date_echeance || '', LIBELLES_STATUT[c.statut]
  ])
  const exporterPdfHandler = () => exporterPDF('cautions.pdf', 'Suivi des cautions bancaires', [{ entetes: entetesExport, lignes: lignesExport.map((l) => l.map((v, i) => (i === 4 ? formaterMontant(v) : v))) }])
  const exporterExcelHandler = () => exporterExcel('cautions.xlsx', [{ nom: 'Cautions', entetes: entetesExport, lignes: lignesExport }])
  const exporterCsvHandler = () => exporterCsv('cautions.csv', entetesExport, lignesExport)

  if (chargement) return <div style={{ color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Cautions bancaires</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Suivi des cautions et garanties émises par les banques</div>
        </div>
        {peutModifier && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvelle caution'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: 14, background: 'var(--marque-vert-profond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Montant total des cautions actives</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.montantActif)}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: '#8A6407', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)', marginBottom: 5 }}>Cautions actives</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{totaux.nbActives}</div>
        </div>
        <div className="carte" style={{ padding: 14, background: totaux.nbBientot > 0 ? 'var(--marque-rouge)' : 'var(--gris-clair-fond)', border: '3px solid white' }}>
          <div style={{ fontSize: 10.5, textTransform: 'uppercase', color: totaux.nbBientot > 0 ? 'rgba(255,255,255,0.82)' : 'var(--encre-doux)', marginBottom: 5 }}>Échéance sous 30 jours</div>
          <div className="chiffre" style={{ fontSize: 17, color: totaux.nbBientot > 0 ? 'white' : 'var(--encre)', fontWeight: 600 }}>{totaux.nbBientot}</div>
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
          {modificationId && <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 14 }}>Modification d'une caution existante.</div>}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Nom / référence de la caution</label>
              <input required value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} placeholder="Ex. Caution de soumission — Marché SNH lot 3" />
            </div>
            <div>
              <label>Type</label>
              <select value={form.type_caution} onChange={(e) => setForm({ ...form, type_caution: e.target.value })}>
                {Object.entries(LIBELLES_TYPE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            <div>
              <label>Banque</label>
              <select value={form.compte_id} onChange={(e) => setForm({ ...form, compte_id: e.target.value })}>
                <option value="">Non spécifiée</option>
                {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div>
              <label>Bénéficiaire</label>
              <input value={form.beneficiaire} onChange={(e) => setForm({ ...form, beneficiaire: e.target.value })} placeholder="Ex. SNH, Douanes…" />
            </div>
            <div>
              <label>Montant (FCFA)</label>
              <input type="number" step="1" min="1" required value={form.montant} onChange={(e) => setForm({ ...form, montant: e.target.value })} />
            </div>
            <div>
              <label>Taux de commission (%/an, optionnel)</label>
              <input type="number" step="0.01" value={form.taux_commission} onChange={(e) => setForm({ ...form, taux_commission: e.target.value })} />
            </div>
            <div>
              <label>Date d'émission</label>
              <input type="date" required value={form.date_emission} onChange={(e) => setForm({ ...form, date_emission: e.target.value })} />
            </div>
            <div>
              <label>Date d'échéance</label>
              <input type="date" value={form.date_echeance} onChange={(e) => setForm({ ...form, date_echeance: e.target.value })} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Objet (optionnel)</label>
              <input value={form.objet} onChange={(e) => setForm({ ...form, objet: e.target.value })} />
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Notes (optionnel)</label>
              <textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
            </div>
          </div>
          <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
            {modificationId ? 'Enregistrer les modifications' : 'Enregistrer la caution'}
          </button>
          {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginTop: 10 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['active', 'Actives'], ['toutes', 'Toutes'], ['levee', 'Levées'], ['expiree', 'Expirées']].map(([v, l]) => (
          <button key={v} onClick={() => setFiltreStatut(v)} className="btn"
            style={{ background: filtreStatut === v ? 'var(--encre)' : 'transparent', color: filtreStatut === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      <div className="carte" style={{ overflow: 'hidden' }}>
        {cautionsFiltrees.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucune caution pour ce filtre.</div>
        ) : (
          <div className="tableau-impression" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%' }}>
              <thead>
                <tr style={{ background: 'var(--marque-vert-profond)' }}>
                  <th style={{ color: 'white' }}>Caution</th>
                  <th style={{ color: 'white' }}>Type</th>
                  <th style={{ color: 'white' }}>Banque</th>
                  <th style={{ color: 'white' }}>Bénéficiaire</th>
                  <th style={{ textAlign: 'right', color: 'white' }}>Montant</th>
                  <th style={{ color: 'white' }}>Émission</th>
                  <th style={{ color: 'white' }}>Échéance</th>
                  <th style={{ color: 'white' }}>Statut</th>
                  {peutModifier && <th style={{ color: 'white' }}></th>}
                </tr>
              </thead>
              <tbody>
                {cautionsFiltrees.map((c) => {
                  const bientot = c.statut === 'active' && c.date_echeance && c.date_echeance <= new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10) && c.date_echeance >= aujourdHui()
                  return (
                    <tr key={c.id} style={{ background: bientot ? '#FDEDEF' : 'transparent' }}>
                      <td style={{ fontWeight: 600 }}>{c.nom}{c.objet && <div style={{ fontSize: 11.5, color: 'var(--encre-doux)', fontWeight: 400 }}>{c.objet}</div>}</td>
                      <td>{LIBELLES_TYPE[c.type_caution]}</td>
                      <td>{c.comptes?.nom || '—'}</td>
                      <td>{c.beneficiaire || '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(c.montant)}</td>
                      <td>{formaterDate(c.date_emission)}</td>
                      <td style={{ color: bientot ? 'var(--danger)' : 'inherit', fontWeight: bientot ? 600 : 400 }}>{c.date_echeance ? formaterDate(c.date_echeance) : '—'}</td>
                      <td>
                        {peutModifier ? (
                          <select value={c.statut} onChange={(e) => changerStatut(c.id, e.target.value)} style={{ width: 105, color: c.statut === 'active' ? 'var(--succes)' : c.statut === 'expiree' ? 'var(--danger)' : 'inherit', fontWeight: 600 }}>
                            {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        ) : LIBELLES_STATUT[c.statut]}
                      </td>
                      {peutModifier && (
                        <td className="no-print" style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button onClick={() => ouvrirModification(c)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}>Modifier</button>
                          <button onClick={() => supprimer(c.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, color: 'var(--danger)', borderColor: 'var(--danger)' }}>Supprimer</button>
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
