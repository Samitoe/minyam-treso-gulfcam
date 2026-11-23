import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, semaineDe, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'
import { BadgeActivite } from '../components/BadgeRole'

const VIDE = { compte_id: '', categorie_id: '', date_prevue: aujourdHui(), libelle: '', sens: 'decaissement', montant: '', statut: 'prevu' }
const LIBELLES_STATUT = { prevu: 'Prévu', depose: 'Déposé', realise: 'Réalisé', annule: 'Annulé' }

export default function Previsions() {
  const { peutSaisir } = useAuth()
  const [comptes, setComptes] = useState([])
  const [categories, setCategories] = useState([])
  const [previsions, setPrevisions] = useState([])
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [form, setForm] = useState(VIDE)
  const [erreur, setErreur] = useState('')
  const [periode, setPeriode] = useState('semaine') // 'jour' | 'semaine' | 'toutes'

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: cat }, { data: p }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      supabase.from('categories').select('*').eq('actif', true).order('type_activite').order('ordre'),
      recupererTout(() => supabase.from('previsions').select('*, comptes(nom), categories(nom, type_activite)').order('date_prevue', { ascending: true }))
    ])
    setComptes(c || [])
    setCategories(cat || [])
    setPrevisions(p || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    const donnees = { ...form, compte_id: form.compte_id || null, categorie_id: form.categorie_id || null, montant: Number(form.montant) }
    const { error } = modificationId
      ? await supabase.from('previsions').update(donnees).eq('id', modificationId)
      : await supabase.from('previsions').insert(donnees)
    if (error) setErreur(error.message)
    else { setForm(VIDE); setModificationId(null); setFormulaireOuvert(false); charger() }
  }

  const ouvrirModification = (p) => {
    setForm({
      compte_id: p.compte_id || '', categorie_id: p.categorie_id || '', date_prevue: p.date_prevue,
      libelle: p.libelle, sens: p.sens, montant: p.montant, statut: p.statut
    })
    setModificationId(p.id)
    setErreur('')
    setFormulaireOuvert(true)
  }

  const annulerFormulaire = () => {
    setForm(VIDE)
    setModificationId(null)
    setFormulaireOuvert(false)
    setErreur('')
  }

  const changerStatut = async (id, statut) => { await supabase.from('previsions').update({ statut }).eq('id', id); charger() }
  const supprimer = async (id) => {
    if (!confirm('Supprimer cette prévision ?')) return
    const { error } = await supabase.from('previsions').delete().eq('id', id)
    if (error) alert("Suppression impossible : " + error.message)
    charger()
  }

  const { debut, fin } = useMemo(() => {
    const auj = aujourdHui()
    if (periode === 'jour') return { debut: auj, fin: auj }
    if (periode === 'semaine') return semaineDe(new Date())
    return { debut: '0000-01-01', fin: '9999-12-31' }
  }, [periode])

  const filtrees = useMemo(
    () => previsions.filter((p) => p.date_prevue >= debut && p.date_prevue <= fin),
    [previsions, debut, fin]
  )

  const totaux = useMemo(() => {
    let encaisse = 0, decaisse = 0
    filtrees.filter((p) => p.statut === 'prevu').forEach((p) => {
      if (p.sens === 'encaissement') encaisse += Number(p.montant); else decaisse += Number(p.montant)
    })
    return { encaisse, decaisse }
  }, [filtrees])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Prévisions — jour / semaine</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Encaissements et décaissements attendus à court terme</div>
        </div>
        {peutSaisir && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvelle prévision'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '0 0 16px' }}>
        <button onClick={() => exporterPDF('previsions.pdf', 'Prévisions', [{ entetes: ['Date', 'Libellé', 'Compte', 'Catégorie', 'Sens', 'Montant', 'Statut'], lignes: filtrees.map((p) => [formaterDate(p.date_prevue), p.libelle, p.comptes?.nom || '', p.categories?.nom || '', p.sens, formaterMontant(p.montant), p.statut]) }])} className="btn btn-fantome">Exporter PDF</button>
        <button onClick={() => exporterExcel('previsions.xlsx', [{ nom: 'Prévisions', titre: 'Prévisions', entetes: ['Date', 'Libellé', 'Compte', 'Catégorie', 'Sens', 'Montant', 'Statut'], lignes: filtrees.map((p) => [formaterDate(p.date_prevue), p.libelle, p.comptes?.nom || '', p.categories?.nom || '', p.sens, p.montant, p.statut]) }])} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={() => exporterCsv('previsions.csv', ['Date', 'Libellé', 'Compte', 'Catégorie', 'Sens', 'Montant', 'Statut'], filtrees.map((p) => [p.date_prevue, p.libelle, p.comptes?.nom || '', p.categories?.nom || '', p.sens, p.montant, p.statut]))} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      {formulaireOuvert && peutSaisir && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
          {modificationId && (
            <div style={{ gridColumn: '1 / -1', fontSize: 12.5, color: 'var(--encre-doux)' }}>Modification d'une prévision existante.</div>
          )}
          <div>
            <label>Compte (optionnel)</label>
            <select value={form.compte_id} onChange={(e) => setForm({ ...form, compte_id: e.target.value })}>
              <option value="">Non spécifié</option>
              {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label>Date prévue</label>
            <input type="date" required value={form.date_prevue} onChange={(e) => setForm({ ...form, date_prevue: e.target.value })} />
          </div>
          <div>
            <label>Sens</label>
            <select value={form.sens} onChange={(e) => setForm({ ...form, sens: e.target.value })}>
              <option value="encaissement">Encaissement</option>
              <option value="decaissement">Décaissement</option>
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Libellé</label>
            <input required value={form.libelle} onChange={(e) => setForm({ ...form, libelle: e.target.value })} placeholder="Ex. Encaissement attendu — cargaison" />
          </div>
          <div>
            <label>Catégorie</label>
            <select value={form.categorie_id} onChange={(e) => setForm({ ...form, categorie_id: e.target.value })}>
              <option value="">Non catégorisé</option>
              <optgroup label="Exploitation">{categories.filter((c) => c.type_activite === 'exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
              <optgroup label="Hors exploitation">{categories.filter((c) => c.type_activite === 'hors_exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
              <optgroup label="Charges de structure">{categories.filter((c) => c.type_activite === 'structure').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
            </select>
          </div>
          <div>
            <label>Montant (FCFA)</label>
            <input type="number" step="1" min="1" required value={form.montant} onChange={(e) => setForm({ ...form, montant: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
              {modificationId ? 'Enregistrer les modifications' : 'Enregistrer'}
            </button>
          </div>
          {erreur && <div style={{ gridColumn: '1 / -1', color: 'var(--danger)', fontSize: 13.5 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['jour', "Aujourd'hui"], ['semaine', 'Cette semaine'], ['toutes', 'Toutes']].map(([v, l]) => (
          <button key={v} onClick={() => setPeriode(v)} className="btn"
            style={{ background: periode === v ? 'var(--encre)' : 'transparent', color: periode === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: '12px 18px', background: 'var(--marque-vert-profond)', border: '4px solid white' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)' }}>Encaissements prévus</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.encaisse)}</div>
        </div>
        <div className="carte" style={{ padding: '12px 18px', background: 'var(--danger)', border: '4px solid white' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)' }}>Décaissements prévus</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.decaisse)}</div>
        </div>
      </div>

      <div className="carte">
        {chargement ? (
          <div style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
        ) : filtrees.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucune prévision pour cette période.</div>
        ) : (
          <table>
            <thead>
              <tr><th>Date</th><th>Libellé</th><th>Compte</th><th>Catégorie</th><th>Montant</th><th>Statut</th>{peutSaisir && <th></th>}</tr>
            </thead>
            <tbody>
              {filtrees.map((p) => (
                <tr key={p.id} style={{ opacity: p.statut === 'annule' ? 0.5 : 1, background: p.statut === 'realise' ? 'var(--succes-fond)' : p.statut === 'depose' ? '#E7F1FA' : 'transparent' }}>
                  <td>{formaterDate(p.date_prevue)}</td>
                  <td style={{ fontWeight: 600 }}>
                    {p.statut === 'realise' && <span style={{ color: 'var(--succes)', marginRight: 6 }}>✓</span>}
                    {p.statut === 'depose' && <span style={{ color: 'var(--marque-bleu-ciel)', marginRight: 6 }}>↳</span>}
                    {p.libelle}
                  </td>
                  <td>{p.comptes?.nom || '—'}</td>
                  <td>
                    {p.categories ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                        <span>{p.categories.nom}</span>
                        <BadgeActivite type={p.categories.type_activite} />
                      </div>
                    ) : '—'}
                  </td>
                  <td className="chiffre" style={{ textAlign: 'right', color: p.sens === 'encaissement' ? 'var(--succes)' : 'var(--danger)', fontWeight: 600 }}>
                    {p.sens === 'encaissement' ? '+' : '−'}{formaterMontant(p.montant)}
                  </td>
                  <td>
                    {peutSaisir ? (
                      <select value={p.statut} onChange={(e) => changerStatut(p.id, e.target.value)} style={{ width: 120, color: p.statut === 'realise' ? 'var(--succes)' : p.statut === 'depose' ? '#2A6A96' : 'inherit', fontWeight: p.statut === 'realise' || p.statut === 'depose' ? 600 : 400 }}>
                        {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                    ) : <span style={{ color: p.statut === 'realise' ? 'var(--succes)' : p.statut === 'depose' ? '#2A6A96' : 'inherit', fontWeight: p.statut === 'realise' || p.statut === 'depose' ? 600 : 400 }}>{LIBELLES_STATUT[p.statut]}</span>}
                  </td>
                  {peutSaisir && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button onClick={() => ouvrirModification(p)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>Modifier</button>
                      <button onClick={() => supprimer(p.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>Supprimer</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
