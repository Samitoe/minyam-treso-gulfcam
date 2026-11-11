import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import BadgeRole from '../components/BadgeRole'
import { photoPourNom } from '../lib/avatars'

const ROLES = [
  { valeur: 'lecture_seule', label: 'Lecture seule' },
  { valeur: 'saisie', label: 'Saisie (transactions et prévisions)' },
  { valeur: 'acces_complet', label: 'Accès complet' },
  { valeur: 'admin', label: 'Administrateur' }
]

export default function AdminUtilisateurs() {
  const { user: utilisateurConnecte } = useAuth()
  const [profils, setProfils] = useState([])
  const [chargement, setChargement] = useState(true)
  const [enregistrementId, setEnregistrementId] = useState(null)
  const [erreur, setErreur] = useState('')

  const charger = async () => {
    setChargement(true)
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: true })
    if (error) setErreur(error.message)
    setProfils(data || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const changerRole = async (id, role) => {
    setErreur('')
    setEnregistrementId(id)
    const { error } = await supabase.from('profiles').update({ role }).eq('id', id)
    if (error) setErreur(error.message)
    else setProfils((prev) => prev.map((p) => (p.id === id ? { ...p, role } : p)))
    setEnregistrementId(null)
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Utilisateurs</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Gérez qui peut consulter ou modifier les données de trésorerie</div>
        </div>
        <button onClick={() => window.print()} className="btn btn-primaire no-print">🖶 Imprimer</button>
      </div>
      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      {erreur && (
        <div style={{ background: 'var(--danger-fond)', color: 'var(--danger)', padding: '10px 14px', borderRadius: 8, fontSize: 13.5, marginBottom: 16 }}>
          {erreur}
        </div>
      )}

      <div className="carte">
        {chargement ? (
          <div style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
        ) : (
          <table>
            <thead>
              <tr><th>Utilisateur</th><th>E-mail</th><th>Rôle actuel</th><th>Modifier le rôle</th></tr>
            </thead>
            <tbody>
              {profils.map((p) => (
                <tr key={p.id}>
                  <td style={{ fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {photoPourNom(p.nom) ? (
                        <img src={photoPourNom(p.nom)} alt={p.nom} style={{ width: 120, height: 120, borderRadius: '50%', objectFit: 'cover' }} />
                      ) : (
                        <div style={{ width: 120, height: 120, borderRadius: '50%', background: '#EFEEE8', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 36, color: 'var(--encre-doux)' }}>
                          {(p.nom || p.email || '?').charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span>
                        {p.nom || '—'}
                        {p.id === utilisateurConnecte.id && <span style={{ marginLeft: 8, fontSize: 11, color: 'var(--encre-doux)', fontWeight: 500 }}>(vous)</span>}
                      </span>
                    </div>
                  </td>
                  <td>{p.email}</td>
                  <td><BadgeRole role={p.role} /></td>
                  <td>
                    <select
                      value={p.role}
                      disabled={p.id === utilisateurConnecte.id || enregistrementId === p.id}
                      onChange={(e) => changerRole(p.id, e.target.value)}
                      style={{ width: 180 }}
                    >
                      {ROLES.map((r) => <option key={r.valeur} value={r.valeur}>{r.label}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div style={{ marginTop: 18, fontSize: 12.5, color: 'var(--encre-doux)', maxWidth: 560, lineHeight: 1.6 }}>
        <strong>Lecture seule</strong> — consultation uniquement, aucune création ni modification.<br />
        <strong>Saisie</strong> — peut créer, modifier et supprimer des transactions et des prévisions (court et long terme), mais ne peut pas créer, modifier ou désactiver de comptes, ni toucher aux catégories.<br />
        <strong>Accès complet</strong> — peut en plus créer et modifier les comptes bancaires.<br />
        <strong>Administrateur</strong> — accès complet, plus la gestion des catégories, la suppression de comptes et la gestion des utilisateurs.
        <br /><br />
        Vous ne pouvez pas changer votre propre rôle — demandez à un autre administrateur si nécessaire.
      </div>
    </div>
  )
}
