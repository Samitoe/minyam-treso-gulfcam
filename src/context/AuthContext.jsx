import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase } from '../supabaseClient'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(true)

  const chargerProfil = useCallback(async (userId) => {
    if (!userId) { setProfile(null); return }
    const { data, error } = await supabase
      .from('profiles')
      .select('id, nom, email, role, created_at')
      .eq('id', userId)
      .single()

    if (error) {
      console.error('Erreur de chargement du profil :', error.message)
      setProfile(null)
    } else {
      setProfile(data)
    }
  }, [])

  useEffect(() => {
    let actif = true
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      if (!actif) return
      setSession(session)
      await chargerProfil(session?.user?.id)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange(async (_event, session) => {
      setSession(session)
      setLoading(true)
      await chargerProfil(session?.user?.id)
      setLoading(false)
    })

    return () => { actif = false; listener.subscription.unsubscribe() }
  }, [chargerProfil])

  const connexion = async (email, mot_de_passe) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password: mot_de_passe })
    return { error }
  }

  const inscription = async (email, mot_de_passe, nom) => {
    const { error } = await supabase.auth.signUp({
      email, password: mot_de_passe, options: { data: { nom } }
    })
    return { error }
  }

  const deconnexion = async () => { await supabase.auth.signOut() }

  const role = profile?.role ?? null
  const estAdmin = role === 'admin'
  const peutModifier = role === 'admin' || role === 'acces_complet'
  const peutSaisir = role === 'admin' || role === 'acces_complet' || role === 'saisie'
  const estLectureSeule = role === 'lecture_seule'

  const value = {
    session, user: session?.user ?? null, profile, role,
    estAdmin, peutModifier, peutSaisir, estLectureSeule, loading,
    connexion, inscription, deconnexion,
    rafraichirProfil: () => chargerProfil(session?.user?.id)
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth doit être utilisé à l’intérieur de <AuthProvider>')
  return ctx
}
