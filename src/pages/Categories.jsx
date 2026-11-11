import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { BadgeActivite } from '../components/BadgeRole'

const TYPES = [
  { valeur: 'exploitation', label: 'Exploitation' },
  { valeur: 'hors_exploitation', label: 'Hors exploitation' },
  { valeur: 'structure', label: 'Charge de structure' }
]

export default function Categories() {
  const [categories, setCategories] = useState([])
  const [chargement, setChargement] = useState(true)
  const [nouveauNom, setNouveauNom] = useState('')
  const [nouveauType, setNouveauType] = useState('exploitation')
  const [erreur, setErreur] = useState('')

  const charger = async () => {
    setChargement(true)
    const { data } = await supabase.from('categories').select('*').order('type_activite').order('ordre')
    setCategories(data || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const ajouter = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!nouveauNom.trim()) return
    const { error } = await supabase.from('categories').insert({ nom: nouveauNom.trim(), type_activite: nouveauType })
    if (error) setErreur(error.message)
    else { setNouveauNom(''); charger() }
  }

  const basculerActif = async (cat) => {
    await supabase.from('categories').update({ actif: !cat.actif }).eq('id', cat.id)
    charger()
  }

  const supprimer = async (id) => {
    if (!confirm('Supprimer cette catégorie ? Les transactions déjà liées la conserveront en référence.')) return
    const { error } = await supabase.from('categories').delete().eq('id', id)
    if (error) alert("Suppression impossible : cette catégorie est probablement déjà utilisée. Vous pouvez la désactiver à la place.")
    charger()
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Catégories analytiques</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>
            Activités d'exploitation, hors exploitation et charges de structure utilisées pour classer les opérations
          </div>
        </div>
        <button onClick={() => window.print()} className="btn btn-primaire no-print">🖶 Imprimer</button>
      </div>
      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      <form onSubmit={ajouter} className="carte" style={{ padding: 20, marginBottom: 24, display: 'flex', gap: 12, alignItems: 'flex-end' }}>
        <div style={{ flex: 1 }}>
          <label>Nouvelle catégorie</label>
          <input value={nouveauNom} onChange={(e) => setNouveauNom(e.target.value)} placeholder="Ex. Prestations logistiques" />
        </div>
        <div style={{ width: 220 }}>
          <label>Type d'activité</label>
          <select value={nouveauType} onChange={(e) => setNouveauType(e.target.value)}>
            {TYPES.map((t) => <option key={t.valeur} value={t.valeur}>{t.label}</option>)}
          </select>
        </div>
        <button className="btn btn-primaire">Ajouter</button>
      </form>
      {erreur && <div style={{ color: 'var(--danger)', fontSize: 13.5, marginBottom: 16 }}>{erreur}</div>}

      {TYPES.map((type) => (
        <div key={type.valeur} className="carte" style={{ marginBottom: 20 }}>
          <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--bordure)', display: 'flex', alignItems: 'center', gap: 10 }}>
            <BadgeActivite type={type.valeur} />
            <span style={{ fontSize: 13, color: 'var(--encre-doux)' }}>
              {categories.filter((c) => c.type_activite === type.valeur).length} catégorie(s)
            </span>
          </div>
          {chargement ? (
            <div style={{ padding: 18, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
          ) : (
            <table>
              <tbody>
                {categories.filter((c) => c.type_activite === type.valeur).map((c) => (
                  <tr key={c.id} style={{ opacity: c.actif ? 1 : 0.5 }}>
                    <td>{c.nom}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button onClick={() => basculerActif(c)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>
                        {c.actif ? 'Désactiver' : 'Réactiver'}
                      </button>
                      <button onClick={() => supprimer(c.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                        Supprimer
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ))}
    </div>
  )
}
