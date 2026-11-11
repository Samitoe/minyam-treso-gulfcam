// Supabase/PostgREST plafonne par défaut chaque requête à 1000 lignes
// (db-max-rows). Une table comme "transactions", alimentée en continu
// depuis des mois sur plusieurs comptes, peut largement dépasser ce seuil —
// et sans .range() explicite, les lignes au-delà du plafond sont
// silencieusement absentes de la réponse, faussant tout calcul de solde
// qui se croit pourtant exhaustif. Cette fonction récupère TOUTES les
// lignes d'une requête, page par page, en rappelant le constructeur fourni
// (une requête Supabase déjà exécutée ne peut pas être "rejouée" avec un
// autre .range()).
export async function recupererTout(construireRequete, taillePage = 1000) {
  let debut = 0
  let tout = []
  while (true) {
    const { data, error } = await construireRequete().range(debut, debut + taillePage - 1)
    if (error) return { data: null, error }
    tout = tout.concat(data || [])
    if (!data || data.length < taillePage) break
    debut += taillePage
  }
  return { data: tout, error: null }
}
