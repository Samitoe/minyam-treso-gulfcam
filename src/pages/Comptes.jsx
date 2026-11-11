import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'

const ETABLISSEMENTS = [
  { nom: 'AFG Bank', type: 'banque' },
  { nom: 'Afriland First Bank', type: 'banque' },
  { nom: 'SGC Cameroun', type: 'banque' },
  { nom: 'CBC Bank', type: 'banque' },
  { nom: 'Access Bank', type: 'banque' },
  { nom: 'CCA Bank', type: 'banque' },
  { nom: 'BICEC', type: 'banque' },
  { nom: 'SCB Bank', type: 'banque' },
  { nom: 'Orange Money', type: 'mobile_money' },
  { nom: 'MTN Mobile Money', type: 'mobile_money' },
  { nom: 'Caisse', type: 'caisse' }
]

const VIDE = { nom: '', etablissement: '', type_compte: 'banque', numero: '', solde_initial: 0, date_solde_initial: aujourdHui() }

export default function Comptes() {
  const { peutModifier, estAdmin } = useAuth()
  const [comptes, setComptes] = useState([])
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [enEdition, setEnEdition] = useState(null)
  const [form, setForm] = useState(VIDE)
  const [erreur, setErreur] = useState('')

  const charger = async () => {
    setChargement(true)
    const { data } = await supabase.from('comptes').select('*').order('ordre', { ascending: true }).order('created_at', { ascending: true })
    setComptes(data || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const choisirEtablissement = (nomEtablissement) => {
    const trouve = ETABLISSEMENTS.find((e) => e.nom === nomEtablissement)
    setForm((f) => ({ ...f, etablissement: nomEtablissement, type_compte: trouve ? trouve.type : f.type_compte }))
  }

  const ouvrirNouveau = () => {
    setEnEdition(null)
    setForm(VIDE)
    setFormulaireOuvert(true)
  }

  const ouvrirEdition = (c) => {
    setEnEdition(c.id)
    setForm({
      nom: c.nom, etablissement: c.etablissement, type_compte: c.type_compte,
      numero: c.numero || '', solde_initial: c.solde_initial, date_solde_initial: c.date_solde_initial
    })
    setFormulaireOuvert(true)
  }

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    const payload = { ...form, solde_initial: Number(form.solde_initial) }

    const { error } = enEdition
      ? await supabase.from('comptes').update(payload).eq('id', enEdition)
      : await supabase.from('comptes').insert(payload)

    if (error) setErreur(error.message)
    else {
      setForm(VIDE)
      setFormulaireOuvert(false)
      setEnEdition(null)
      charger()
    }
  }

  const desactiver = async (id) => {
    await supabase.from('comptes').update({ actif: false }).eq('id', id)
    charger()
  }

  const reactiver = async (id) => {
    await supabase.from('comptes').update({ actif: true }).eq('id', id)
    charger()
  }

  const supprimer = async (id) => {
    if (!confirm('Supprimer définitivement ce compte et toutes ses transactions ?')) return
    const { error } = await supabase.from('comptes').delete().eq('id', id)
    if (error) alert("Suppression impossible : " + error.message)
    charger()
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Comptes</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Banques, mobile money et caisse</div>
        </div>
        {peutModifier && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? setFormulaireOuvert(false) : ouvrirNouveau())}>
            {formulaireOuvert ? 'Annuler' : '+ Nouveau compte'}
          </button>
        )}
      </div>

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '14px 0' }}>
        <button onClick={() => exporterPDF('comptes.pdf', 'Comptes', [{ entetes: ['Compte', 'Établissement', 'Type', "Solde d'ouverture", 'Date', 'Statut'], lignes: comptes.map((c) => [c.nom, c.etablissement, c.type_compte, formaterMontant(c.solde_initial), formaterDate(c.date_solde_initial), c.actif ? 'Actif' : 'Désactivé']) }])} className="btn btn-fantome">Exporter PDF</button>
        <button onClick={() => exporterExcel('comptes.xlsx', [{ nom: 'Comptes', entetes: ['Compte', 'Établissement', 'Type', "Solde d'ouverture", 'Date', 'Statut'], lignes: comptes.map((c) => [c.nom, c.etablissement, c.type_compte, c.solde_initial, c.date_solde_initial, c.actif ? 'Actif' : 'Désactivé']) }])} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={() => exporterCsv('comptes.csv', ['Compte', 'Établissement', 'Type', "Solde d'ouverture", 'Date', 'Statut'], comptes.map((c) => [c.nom, c.etablissement, c.type_compte, c.solde_initial, c.date_solde_initial, c.actif ? 'Actif' : 'Désactivé']))} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      {formulaireOuvert && peutModifier && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div>
            <label>Nom du compte</label>
            <input required value={form.nom} onChange={(e) => setForm({ ...form, nom: e.target.value })} placeholder="Ex. Compte principal exploitation" />
          </div>
          <div>
            <label>Établissement</label>
            <input required list="etablissements" value={form.etablissement} onChange={(e) => choisirEtablissement(e.target.value)} placeholder="Choisir ou saisir un établissement" />
            <datalist id="etablissements">
              {ETABLISSEMENTS.map((e) => <option key={e.nom} value={e.nom} />)}
            </datalist>
          </div>
          <div>
            <label>Type</label>
            <select value={form.type_compte} onChange={(e) => setForm({ ...form, type_compte: e.target.value })}>
              <option value="banque">Compte bancaire</option>
              <option value="mobile_money">Mobile money</option>
              <option value="caisse">Caisse</option>
            </select>
          </div>
          <div>
            <label>Numéro (optionnel)</label>
            <input value={form.numero} onChange={(e) => setForm({ ...form, numero: e.target.value })} placeholder="RIB / numéro de compte" />
          </div>
          <div>
            <label>Solde d'ouverture (FCFA)</label>
            <input type="number" step="1" value={form.solde_initial} onChange={(e) => setForm({ ...form, solde_initial: e.target.value })} />
          </div>
          <div>
            <label>Date du solde d'ouverture</label>
            <input type="date" required value={form.date_solde_initial} onChange={(e) => setForm({ ...form, date_solde_initial: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
              {enEdition ? 'Enregistrer les modifications' : 'Créer le compte'}
            </button>
          </div>
          {erreur && <div style={{ gridColumn: '1 / -1', color: 'var(--danger)', fontSize: 13.5 }}>{erreur}</div>}
        </form>
      )}

      <div className="carte">
        {chargement ? (
          <div style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
        ) : comptes.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucun compte enregistré pour le moment.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Compte</th>
                <th>Établissement</th>
                <th>Type</th>
                <th>Solde d'ouverture</th>
                <th>Date</th>
                <th>Statut</th>
                {peutModifier && <th></th>}
              </tr>
            </thead>
            <tbody>
              {comptes.map((c) => (
                <tr key={c.id} style={{ opacity: c.actif ? 1 : 0.5 }}>
                  <td style={{ fontWeight: 600 }}>{c.nom}</td>
                  <td>{c.etablissement}</td>
                  <td style={{ textTransform: 'capitalize' }}>{c.type_compte.replace('_', ' ')}</td>
                  <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(c.solde_initial)}</td>
                  <td>{formaterDate(c.date_solde_initial)}</td>
                  <td>{c.actif ? 'Actif' : 'Désactivé'}</td>
                  {peutModifier && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button onClick={() => ouvrirEdition(c)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>
                        Modifier
                      </button>
                      {c.actif ? (
                        <button onClick={() => desactiver(c.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>
                          Désactiver
                        </button>
                      ) : (
                        <button onClick={() => reactiver(c.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>
                          Réactiver
                        </button>
                      )}
                      {estAdmin && (
                        <button onClick={() => supprimer(c.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                          Supprimer
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {!peutModifier && (
        <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--encre-doux)' }}>
          Vous êtes en lecture seule — contactez un administrateur pour obtenir les droits de modification.
        </div>
      )}
    </div>
  )
}
