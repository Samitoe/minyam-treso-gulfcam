import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import logo from '../assets/logo-gulfcam.png'
import { IconeGoutte, IconeAncre } from '../components/IconesMarque'

export default function Connexion() {
  const { user, connexion, inscription } = useAuth()
  const [modeInscription, setModeInscription] = useState(false)
  const [email, setEmail] = useState('')
  const [motDePasse, setMotDePasse] = useState('')
  const [nom, setNom] = useState('')
  const [erreur, setErreur] = useState('')
  const [info, setInfo] = useState('')
  const [envoi, setEnvoi] = useState(false)

  if (user) return <Navigate to="/" replace />

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    setInfo('')
    setEnvoi(true)

    if (modeInscription) {
      const { error } = await inscription(email, motDePasse, nom)
      if (error) setErreur(traduireErreur(error.message))
      else setInfo('Compte créé. Vous êtes en lecture seule par défaut — un administrateur doit vous accorder des droits supplémentaires. Vous pouvez vous connecter dès maintenant.')
    } else {
      const { error } = await connexion(email, motDePasse)
      if (error) setErreur(traduireErreur(error.message))
    }
    setEnvoi(false)
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--degrade-app)' }}>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 20px' }}>
        <div className="carte" style={{ width: 420, padding: 36 }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, marginBottom: 10, textAlign: 'center' }}>
            <img src={logo} alt="GULFCAM" style={{ width: 230, height: 230, objectFit: 'contain' }} />
            <div>
              <div className="display" style={{ fontSize: 21 }}>Gulfcam Tréso App</div>
              <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>GULFCAM SAS — Gestion de trésorerie</div>
            </div>
          </div>
          <div className="liegue-marque" style={{ margin: '18px 0 22px' }} />

          <h2 style={{ fontSize: 18, marginBottom: 18 }}>
            {modeInscription ? 'Créer un compte' : 'Connexion'}
          </h2>

          <form onSubmit={soumettre} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {modeInscription && (
              <div>
                <label>Nom complet</label>
                <input value={nom} onChange={(e) => setNom(e.target.value)} required placeholder="Ex. Samuel Minyam" />
              </div>
            )}
            <div>
              <label>Adresse e-mail</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required placeholder="prenom.nom@gulfcam.cm" />
            </div>
            <div>
              <label>Mot de passe</label>
              <input type="password" value={motDePasse} onChange={(e) => setMotDePasse(e.target.value)} required minLength={6} placeholder="••••••••" />
            </div>

            {erreur && <div style={{ background: 'var(--danger-fond)', color: 'var(--danger)', padding: '10px 12px', borderRadius: 8, fontSize: 13.5 }}>{erreur}</div>}
            {info && <div style={{ background: 'var(--succes-fond)', color: 'var(--succes)', padding: '10px 12px', borderRadius: 8, fontSize: 13.5 }}>{info}</div>}

            <button className="btn btn-primaire" disabled={envoi} style={{ justifyContent: 'center', marginTop: 6 }}>
              {envoi ? 'Veuillez patienter…' : modeInscription ? 'Créer mon compte' : 'Se connecter'}
            </button>
          </form>

          <button
            onClick={() => { setModeInscription(!modeInscription); setErreur(''); setInfo('') }}
            className="btn btn-fantome"
            style={{ width: '100%', justifyContent: 'center', marginTop: 12, border: 'none', color: 'var(--marque-rouge)' }}
          >
            {modeInscription ? 'J’ai déjà un compte' : 'Créer un nouveau compte'}
          </button>
        </div>
      </div>

      <div style={{ background: 'var(--marque-vert-profond)', padding: '16px 40px', display: 'flex', gap: 40, justifyContent: 'center', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#EAF3EC' }}>
          <IconeGoutte taille={22} couleur="#F2B705" />
          <span style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.02em' }}>Distribution de produits pétroliers</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#EAF3EC' }}>
          <IconeAncre taille={22} couleur="#F2B705" />
          <span style={{ fontSize: 12.5, fontWeight: 600, letterSpacing: '0.02em' }}>Transport maritime</span>
        </div>
      </div>
    </div>
  )
}

function traduireErreur(message) {
  if (message.includes('Invalid login credentials')) return 'E-mail ou mot de passe incorrect.'
  if (message.includes('User already registered')) return 'Un compte existe déjà avec cet e-mail.'
  if (message.includes('Password should be')) return 'Le mot de passe doit contenir au moins 6 caractères.'
  if (message.includes('rate limit')) return 'Trop de tentatives — patientez quelques minutes avant de réessayer, ou demandez à un administrateur de désactiver la confirmation par e-mail.'
  return message
}
