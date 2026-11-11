const LIBELLES_ROLE = {
  admin: 'Administrateur',
  acces_complet: 'Accès complet',
  saisie: 'Saisie',
  lecture_seule: 'Lecture seule'
}

export function BadgeRole({ role }) {
  if (!role) return null
  return <span className={`badge badge-${role}`}>{LIBELLES_ROLE[role] ?? role}</span>
}

const LIBELLES_ACTIVITE = {
  exploitation: 'Exploitation',
  hors_exploitation: 'Hors exploitation',
  structure: 'Structure'
}

export function BadgeActivite({ type }) {
  if (!type) return null
  return <span className={`badge badge-${type}`}>{LIBELLES_ACTIVITE[type] ?? type}</span>
}

export default BadgeRole
