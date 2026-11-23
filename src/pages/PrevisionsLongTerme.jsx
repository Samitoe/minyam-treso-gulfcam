import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'
import { BadgeActivite } from '../components/BadgeRole'

const VIDE_ENTETE = { libelle: '', categorie_id: '', compte_id: '', sens: 'decaissement', notes: '' }
const LIBELLES_STATUT = { prevu: 'Prévu', realise: 'Réalisé', annule: 'Annulé' }

export default function PrevisionsLongTerme() {
  const { peutSaisir } = useAuth()
  const [comptes, setComptes] = useState([])
  const [categories, setCategories] = useState([])
  const [items, setItems] = useState([])
  const [echeancesParItem, setEcheancesParItem] = useState({})
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [entete, setEntete] = useState(VIDE_ENTETE)
  const [nouvellesEcheances, setNouvellesEcheances] = useState([{ date_echeance: aujourdHui(), montant: '' }])
  const [erreur, setErreur] = useState('')
  const [ouvert, setOuvert] = useState({})
  const [filtreType, setFiltreType] = useState('toutes')
  const [ajoutEcheance, setAjoutEcheance] = useState({}) // { [itemId]: {date, montant} }
  const [echeanceEnEdition, setEcheanceEnEdition] = useState(null) // id de l'échéance en cours de modification
  const [editionEcheance, setEditionEcheance] = useState({ date_echeance: '', montant: '' })

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: cat }, { data: plt }, { data: ech }] = await Promise.all([
      supabase.from('comptes').select('id, nom').eq('actif', true).order('nom'),
      supabase.from('categories').select('*').eq('actif', true).order('type_activite').order('ordre'),
      recupererTout(() => supabase.from('previsions_long_terme').select('*, comptes(nom), categories(nom, type_activite)').order('created_at', { ascending: false })),
      recupererTout(() => supabase.from('echeances_long_terme').select('*').order('date_echeance', { ascending: true }))
    ])
    setComptes(c || [])
    setCategories(cat || [])
    setItems(plt || [])
    const groupe = {}
    ;(ech || []).forEach((e) => {
      if (!groupe[e.prevision_long_terme_id]) groupe[e.prevision_long_terme_id] = []
      groupe[e.prevision_long_terme_id].push(e)
    })
    setEcheancesParItem(groupe)
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const ajouterLigneEcheance = () => setNouvellesEcheances((l) => [...l, { date_echeance: aujourdHui(), montant: '' }])
  const retirerLigneEcheance = (i) => setNouvellesEcheances((l) => l.filter((_, idx) => idx !== i))
  const majLigneEcheance = (i, champ, valeur) => setNouvellesEcheances((l) => l.map((e, idx) => idx === i ? { ...e, [champ]: valeur } : e))

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')

    if (modificationId) {
      // Modification : seul l'en-tête change, les échéances se gèrent séparément ci-dessous.
      const { error } = await supabase.from('previsions_long_terme').update({
        ...entete, compte_id: entete.compte_id || null, categorie_id: entete.categorie_id || null
      }).eq('id', modificationId)
      if (error) { setErreur(error.message); return }
      setEntete(VIDE_ENTETE)
      setModificationId(null)
      setFormulaireOuvert(false)
      charger()
      return
    }

    const echeancesValides = nouvellesEcheances.filter((e) => e.date_echeance && Number(e.montant) > 0)
    if (echeancesValides.length === 0) { setErreur('Ajoutez au moins une échéance avec une date et un montant.'); return }

    const { data: nouvelItem, error } = await supabase.from('previsions_long_terme').insert({
      ...entete, compte_id: entete.compte_id || null, categorie_id: entete.categorie_id || null
    }).select().single()

    if (error) { setErreur(error.message); return }

    const { error: erreurEcheances } = await supabase.from('echeances_long_terme').insert(
      echeancesValides.map((e) => ({ prevision_long_terme_id: nouvelItem.id, date_echeance: e.date_echeance, montant: Number(e.montant) }))
    )
    if (erreurEcheances) { setErreur(erreurEcheances.message); return }

    setEntete(VIDE_ENTETE)
    setNouvellesEcheances([{ date_echeance: aujourdHui(), montant: '' }])
    setFormulaireOuvert(false)
    charger()
  }

  const ouvrirModificationItem = (item) => {
    setEntete({
      libelle: item.libelle, categorie_id: item.categorie_id || '', compte_id: item.compte_id || '',
      sens: item.sens, notes: item.notes || ''
    })
    setModificationId(item.id)
    setErreur('')
    setFormulaireOuvert(true)
  }

  const annulerFormulaire = () => {
    setEntete(VIDE_ENTETE)
    setNouvellesEcheances([{ date_echeance: aujourdHui(), montant: '' }])
    setModificationId(null)
    setFormulaireOuvert(false)
    setErreur('')
  }

  const ouvrirEditionEcheance = (e) => { setEcheanceEnEdition(e.id); setEditionEcheance({ date_echeance: e.date_echeance, montant: e.montant }) }
  const annulerEditionEcheance = () => { setEcheanceEnEdition(null) }
  const enregistrerEcheance = async (id) => {
    if (!editionEcheance.date_echeance || !(Number(editionEcheance.montant) > 0)) return
    const { error } = await supabase.from('echeances_long_terme')
      .update({ date_echeance: editionEcheance.date_echeance, montant: Number(editionEcheance.montant) })
      .eq('id', id)
    if (error) alert(error.message)
    else { setEcheanceEnEdition(null); charger() }
  }

  const ajouterEcheanceAItem = async (itemId) => {
    const saisie = ajoutEcheance[itemId]
    if (!saisie?.date_echeance || !(Number(saisie?.montant) > 0)) return
    const { error } = await supabase.from('echeances_long_terme').insert({
      prevision_long_terme_id: itemId, date_echeance: saisie.date_echeance, montant: Number(saisie.montant)
    })
    if (error) alert(error.message)
    else { setAjoutEcheance((a) => ({ ...a, [itemId]: { date_echeance: aujourdHui(), montant: '' } })); charger() }
  }

  const changerStatutEcheance = async (id, statut) => { await supabase.from('echeances_long_terme').update({ statut }).eq('id', id); charger() }
  const supprimerEcheance = async (id) => {
    if (!confirm('Supprimer cette échéance ?')) return
    await supabase.from('echeances_long_terme').delete().eq('id', id)
    charger()
  }
  const supprimerItem = async (id) => {
    if (!confirm('Supprimer cette prévision et toutes ses échéances ?')) return
    const { error } = await supabase.from('previsions_long_terme').delete().eq('id', id)
    if (error) alert(error.message)
    charger()
  }

  const itemsFiltres = useMemo(
    () => items.filter((i) => filtreType === 'toutes' || i.categories?.type_activite === filtreType),
    [items, filtreType]
  )

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Prévisions long terme</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Encaissements et décaissements attendus à plus d'une semaine, avec échéances</div>
        </div>
        {peutSaisir && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvelle prévision'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <div className="no-print" style={{ display: 'flex', gap: 8, margin: '0 0 16px' }}>
        {(() => {
          const entetes = ['Libellé', 'Catégorie', 'Compte', 'Sens', 'Date échéance', 'Montant', 'Statut']
          const lignes = itemsFiltres.flatMap((item) => (echeancesParItem[item.id] || []).map((e) => [
            item.libelle, item.categories?.nom || '', item.comptes?.nom || '', item.sens, e.date_echeance, e.montant, e.statut
          ]))
          const lignesFormatees = lignes.map((l) => l.map((v, i) => (i === 4 ? formaterDate(v) : i === 5 ? formaterMontant(v) : v)))
          return (
            <>
              <button onClick={() => exporterPDF('previsions_long_terme.pdf', 'Prévisions long terme', [{ entetes, lignes: lignesFormatees }])} className="btn btn-fantome">Exporter PDF</button>
              <button onClick={() => exporterExcel('previsions_long_terme.xlsx', [{ nom: 'Prévisions LT', titre: 'Prévisions long terme', entetes, lignes: lignes.map((l) => l.map((v, i) => (i === 4 ? formaterDate(v) : v))) }])} className="btn btn-fantome">Exporter Excel</button>
              <button onClick={() => exporterCsv('previsions_long_terme.csv', entetes, lignes)} className="btn btn-fantome">Exporter CSV</button>
              <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
            </>
          )
        })()}
      </div>

      {formulaireOuvert && peutSaisir && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24 }}>
          {modificationId && (
            <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', marginBottom: 14 }}>
              Modification des informations générales de cette prévision. Les échéances se modifient individuellement, en dépliant la prévision dans la liste ci-dessous.
            </div>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 18 }}>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Libellé</label>
              <input required value={entete.libelle} onChange={(e) => setEntete({ ...entete, libelle: e.target.value })} placeholder="Ex. Contrat d'affrètement — cargaison T3" />
            </div>
            <div>
              <label>Sens</label>
              <select value={entete.sens} onChange={(e) => setEntete({ ...entete, sens: e.target.value })}>
                <option value="encaissement">Encaissement</option>
                <option value="decaissement">Décaissement</option>
              </select>
            </div>
            <div>
              <label>Catégorie</label>
              <select value={entete.categorie_id} onChange={(e) => setEntete({ ...entete, categorie_id: e.target.value })}>
                <option value="">Non catégorisé</option>
                <optgroup label="Exploitation">{categories.filter((c) => c.type_activite === 'exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
                <optgroup label="Hors exploitation">{categories.filter((c) => c.type_activite === 'hors_exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
                <optgroup label="Charges de structure">{categories.filter((c) => c.type_activite === 'structure').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}</optgroup>
              </select>
            </div>
            <div>
              <label>Compte concerné (optionnel)</label>
              <select value={entete.compte_id} onChange={(e) => setEntete({ ...entete, compte_id: e.target.value })}>
                <option value="">Non spécifié</option>
                {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </select>
            </div>
            <div style={{ gridColumn: '1 / -1' }}>
              <label>Notes (optionnel)</label>
              <textarea rows={2} value={entete.notes} onChange={(e) => setEntete({ ...entete, notes: e.target.value })} placeholder="Contexte, référence contrat…" />
            </div>
          </div>

          {!modificationId && (
            <>
              <label style={{ display: 'block', marginBottom: 8 }}>Échéances</label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 10 }}>
                {nouvellesEcheances.map((e, i) => (
                  <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                    <input type="date" value={e.date_echeance} onChange={(ev) => majLigneEcheance(i, 'date_echeance', ev.target.value)} style={{ width: 170 }} />
                    <input type="number" step="1" min="1" placeholder="Montant FCFA" value={e.montant} onChange={(ev) => majLigneEcheance(i, 'montant', ev.target.value)} />
                    {nouvellesEcheances.length > 1 && (
                      <button type="button" onClick={() => retirerLigneEcheance(i)} className="btn btn-fantome" style={{ padding: '6px 10px', fontSize: 12.5 }}>Retirer</button>
                    )}
                  </div>
                ))}
              </div>
              <button type="button" onClick={ajouterLigneEcheance} className="btn btn-fantome" style={{ marginBottom: 18 }}>+ Ajouter une échéance</button>
            </>
          )}

          <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
            {modificationId ? 'Enregistrer les modifications' : 'Enregistrer la prévision'}
          </button>
          {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginTop: 10 }}>{erreur}</div>}
        </form>
      )}

      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {[['toutes', 'Toutes'], ['exploitation', 'Exploitation'], ['hors_exploitation', 'Hors exploitation'], ['structure', 'Charges de structure']].map(([v, l]) => (
          <button key={v} onClick={() => setFiltreType(v)} className="btn"
            style={{ background: filtreType === v ? 'var(--encre)' : 'transparent', color: filtreType === v ? 'white' : 'var(--encre)', border: '1px solid var(--bordure)' }}>
            {l}
          </button>
        ))}
      </div>

      {chargement ? (
        <div className="carte" style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
      ) : itemsFiltres.length === 0 ? (
        <div className="carte" style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucune prévision long terme enregistrée.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {itemsFiltres.map((item) => {
            const echeances = echeancesParItem[item.id] || []
            const montantTotal = echeances.reduce((s, e) => s + Number(e.montant), 0)
            const restant = echeances.filter((e) => e.statut === 'prevu').reduce((s, e) => s + Number(e.montant), 0)
            const estOuvert = !!ouvert[item.id]
            return (
              <div key={item.id} className="carte">
                <div
                  onClick={() => setOuvert((o) => ({ ...o, [item.id]: !o[item.id] }))}
                  style={{ padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}
                >
                  <span style={{ fontSize: 12, color: 'var(--encre-doux)', width: 14 }}>{estOuvert ? '▾' : '▸'}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 600 }}>{item.libelle}</div>
                    <div style={{ fontSize: 12.5, color: 'var(--encre-doux)', display: 'flex', gap: 8, marginTop: 3, alignItems: 'center' }}>
                      {item.categories && <BadgeActivite type={item.categories.type_activite} />}
                      <span>{item.categories?.nom || 'Non catégorisé'}</span>
                      {item.comptes && <span>· {item.comptes.nom}</span>}
                      <span>· {echeances.length} échéance(s)</span>
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="chiffre" style={{ fontWeight: 600, color: item.sens === 'encaissement' ? 'var(--succes)' : 'var(--danger)' }}>
                      {item.sens === 'encaissement' ? '+' : '−'}{formaterMontant(montantTotal)}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--encre-doux)' }}>dont {formaterMontant(restant)} restant</div>
                  </div>
                  {peutSaisir && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button onClick={(e) => { e.stopPropagation(); ouvrirModificationItem(item) }} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5 }}>
                        Modifier
                      </button>
                      <button onClick={(e) => { e.stopPropagation(); supprimerItem(item.id) }} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                        Supprimer
                      </button>
                    </div>
                  )}
                </div>

                {estOuvert && (
                  <div style={{ borderTop: '1px solid var(--bordure)', padding: '4px 20px 18px' }}>
                    {item.notes && <div style={{ fontSize: 13, color: 'var(--encre-doux)', margin: '12px 0' }}>{item.notes}</div>}
                    <table>
                      <thead><tr><th>Échéance</th><th>Montant</th><th>Statut</th>{peutSaisir && <th></th>}</tr></thead>
                      <tbody>
                        {echeances.map((e) => (
                          echeanceEnEdition === e.id ? (
                            <tr key={e.id}>
                              <td><input type="date" value={editionEcheance.date_echeance} onChange={(ev) => setEditionEcheance({ ...editionEcheance, date_echeance: ev.target.value })} style={{ width: 150 }} /></td>
                              <td><input type="number" step="1" min="1" value={editionEcheance.montant} onChange={(ev) => setEditionEcheance({ ...editionEcheance, montant: ev.target.value })} style={{ width: 130 }} /></td>
                              <td colSpan={2} style={{ textAlign: 'right' }}>
                                <button onClick={() => enregistrerEcheance(e.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}>Enregistrer</button>
                                <button onClick={annulerEditionEcheance} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12 }}>Annuler</button>
                              </td>
                            </tr>
                          ) : (
                            <tr key={e.id} style={{ opacity: e.statut === 'annule' ? 0.5 : 1 }}>
                              <td>{formaterDate(e.date_echeance)}</td>
                              <td className="chiffre" style={{ textAlign: 'right' }}>{formaterMontant(e.montant)}</td>
                              <td>
                                {peutSaisir ? (
                                  <select value={e.statut} onChange={(ev) => changerStatutEcheance(e.id, ev.target.value)} style={{ width: 120 }}>
                                    {Object.entries(LIBELLES_STATUT).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                                  </select>
                                ) : LIBELLES_STATUT[e.statut]}
                              </td>
                              {peutSaisir && (
                                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  <button onClick={() => ouvrirEditionEcheance(e)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12, marginRight: 6 }}>Modifier</button>
                                  <button onClick={() => supprimerEcheance(e.id)} className="btn btn-fantome" style={{ padding: '4px 9px', fontSize: 12 }}>Retirer</button>
                                </td>
                              )}
                            </tr>
                          )
                        ))}
                      </tbody>
                    </table>

                    {peutSaisir && (
                      <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 14 }}>
                        <input type="date" value={ajoutEcheance[item.id]?.date_echeance || aujourdHui()}
                          onChange={(e) => setAjoutEcheance((a) => ({ ...a, [item.id]: { ...a[item.id], date_echeance: e.target.value } }))}
                          style={{ width: 170 }} />
                        <input type="number" step="1" min="1" placeholder="Montant FCFA"
                          value={ajoutEcheance[item.id]?.montant || ''}
                          onChange={(e) => setAjoutEcheance((a) => ({ ...a, [item.id]: { ...a[item.id], montant: e.target.value } }))} />
                        <button onClick={() => ajouterEcheanceAItem(item.id)} className="btn btn-fantome">+ Ajouter une échéance</button>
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
