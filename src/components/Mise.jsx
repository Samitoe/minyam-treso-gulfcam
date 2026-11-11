import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Landmark,
  ArrowLeftRight,
  CalendarDays,
  CalendarRange,
  CreditCard,
  ShieldCheck,
  PiggyBank,
  FileText,
  NotebookPen,
  BookOpen,
  Tags,
  Users,
  LogOut
} from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import BadgeRole from './BadgeRole'
import AlerteCaisse from './AlerteCaisse'
import { IconeGoutte, IconeAncre } from './IconesMarque'
import logo from '../assets/logo-gulfcam.png'
import { photoPourNom } from '../lib/avatars'

const GROUPES = [
  {
    titre: 'Trésorerie',
    couleur: '#5AB4E0',
    items: [
      { to: '/', label: 'Tableau de bord', icone: LayoutDashboard, exact: true },
      { to: '/comptes', label: 'Comptes', icone: Landmark },
      { to: '/transactions', label: 'Transactions', icone: ArrowLeftRight }
    ]
  },
  {
    titre: 'Prévisions',
    couleur: '#C68FE6',
    items: [
      { to: '/previsions', label: 'Jour / semaine', icone: CalendarDays },
      { to: '/previsions-long-terme', label: 'Long terme', icone: CalendarRange }
    ]
  },
  {
    titre: 'Financements',
    couleur: '#F2B705',
    items: [
      { to: '/emprunts', label: 'Emprunts bancaires', icone: CreditCard },
      { to: '/cautions', label: 'Cautions bancaires', icone: ShieldCheck },
      { to: '/depots-a-terme', label: 'Dépôts à terme', icone: PiggyBank },
      { to: '/lettres-credit', label: 'Lettres de crédit', icone: FileText }
    ]
  },
  {
    titre: 'Contrôle',
    couleur: '#6FCF97',
    items: [
      { to: '/brouillard-caisse', label: 'Brouillard de caisse', icone: NotebookPen },
      { to: '/brouillard-banques', label: 'Brouillard des banques', icone: BookOpen }
    ]
  }
]

function styleLien(estActif, couleur) {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '8px 10px',
    borderRadius: 9,
    textDecoration: 'none',
    color: estActif ? 'white' : '#C3C9C4',
    background: estActif ? `linear-gradient(90deg, ${couleur}30, ${couleur}12)` : undefined,
    boxShadow: estActif ? `inset 3px 0 0 ${couleur}` : 'none',
    fontSize: 13.5,
    fontWeight: estActif ? 600 : 500
  }
}

export default function Mise({ children }) {
  const { profile, estAdmin, deconnexion } = useAuth()
  const navigate = useNavigate()

  const seDeconnecter = async () => {
    await deconnexion()
    navigate('/connexion')
  }

  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside
        style={{
          width: 264,
          background: 'var(--degrade-sidebar)',
          color: '#EDEFEC',
          display: 'flex',
          flexDirection: 'column',
          padding: '22px 14px',
          flexShrink: 0
        }}
        className="no-print"
      >
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, marginBottom: 10, textAlign: 'center' }}>
          <img src={logo} alt="GULFCAM" style={{ width: 190, height: 190, objectFit: 'contain', background: 'white', borderRadius: 16, padding: 10 }} />
          <div>
            <div className="display" style={{ color: 'white', fontSize: 17, lineHeight: 1.1 }}>Gulfcam Tréso</div>
            <div style={{ fontSize: 10.5, color: '#A9B0AA', letterSpacing: '0.04em', textTransform: 'uppercase' }}>GULFCAM SAS</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 14, margin: '4px 0 10px', color: 'rgba(255,255,255,0.75)' }}>
          <IconeGoutte taille={15} couleur="#F2B705" />
          <IconeAncre taille={15} couleur="#F2B705" />
        </div>
        <div className="liegue-marque" style={{ margin: '4px 0 16px' }} />

        <nav style={{ display: 'flex', flexDirection: 'column', gap: 14, flex: 1, overflowY: 'auto', paddingRight: 2 }}>
          {GROUPES.map((groupe) => (
            <div key={groupe.titre}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px 4px' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: groupe.couleur, boxShadow: `0 0 6px ${groupe.couleur}`, flexShrink: 0 }} />
                <span style={{ fontSize: 15, color: groupe.couleur, letterSpacing: '0.02em', fontWeight: 700 }}>{groupe.titre}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {groupe.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={!!item.exact}
                    className="lien-nav"
                    style={({ isActive }) => styleLien(isActive, groupe.couleur)}
                  >
                    {({ isActive }) => (
                      <>
                        <item.icone size={16} strokeWidth={2} color={isActive ? groupe.couleur : '#8B948E'} style={{ flexShrink: 0 }} />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}

          {estAdmin && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '0 0 8px 4px' }}>
                <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#9AA0A6', boxShadow: '0 0 6px #9AA0A6', flexShrink: 0 }} />
                <span style={{ fontSize: 15, color: '#9AA0A6', letterSpacing: '0.02em', fontWeight: 700 }}>Administration</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <NavLink to="/categories" className="lien-nav" style={({ isActive }) => styleLien(isActive, '#9AA0A6')}>
                  {({ isActive }) => (
                    <>
                      <Tags size={16} strokeWidth={2} color={isActive ? '#9AA0A6' : '#8B948E'} />
                      Catégories
                    </>
                  )}
                </NavLink>
                <NavLink to="/admin/utilisateurs" className="lien-nav" style={({ isActive }) => styleLien(isActive, '#9AA0A6')}>
                  {({ isActive }) => (
                    <>
                      <Users size={16} strokeWidth={2} color={isActive ? '#9AA0A6' : '#8B948E'} />
                      Utilisateurs
                    </>
                  )}
                </NavLink>
              </div>
            </div>
          )}
        </nav>

        <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 14, marginTop: 14, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, textAlign: 'center' }}>
          {photoPourNom(profile?.nom) && (
            <img src={photoPourNom(profile?.nom)} alt={profile?.nom} style={{ width: 152, height: 152, borderRadius: '50%', objectFit: 'cover', border: '3px solid rgba(255,255,255,0.25)' }} />
          )}
          <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'white', marginBottom: 4 }}>
              {profile?.nom || profile?.email}
            </div>
            <BadgeRole role={profile?.role} />
          </div>
        </div>
        <div style={{ marginTop: 12 }}>
          <button onClick={seDeconnecter} className="btn btn-fantome" style={{ width: '100%', borderColor: 'rgba(255,255,255,0.2)', color: '#EDEFEC', justifyContent: 'center', gap: 8 }}>
            <LogOut size={15} strokeWidth={2} />
            Se déconnecter
          </button>
        </div>
      </aside>

      <main style={{ flex: 1, padding: '18px 14px' }}>
        <AlerteCaisse />
        {children}
      </main>
    </div>
  )
}
