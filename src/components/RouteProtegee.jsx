import { Navigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

export default function RouteProtegee({ children, reserveAdmin = false }) {
  const { user, estAdmin, loading } = useAuth()

  if (loading) {
    return (
      <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', color: 'var(--encre-doux)' }}>
        Chargement…
      </div>
    )
  }

  if (!user) return <Navigate to="/connexion" replace />
  if (reserveAdmin && !estAdmin) return <Navigate to="/" replace />

  return children
}
