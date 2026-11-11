import samuel from '../assets/avatars/samuel.jpeg'
import florette from '../assets/avatars/florette.jpeg'
import manfred from '../assets/avatars/manfred.jpeg'
import melanie from '../assets/avatars/melanie.jpeg'

// Association nom -> photo, par mot-clé (insensible à la casse). Complétez
// cette liste au fur et à mesure que de nouvelles photos sont fournies.
const PHOTOS = [
  { motsCles: ['samuel', 'minyam'], photo: samuel },
  { motsCles: ['florette', 'ngassa'], photo: florette },
  { motsCles: ['manfred', 'bekono'], photo: manfred },
  { motsCles: ['melanie', 'mélanie', 'penda'], photo: melanie }
]

export function photoPourNom(nom) {
  if (!nom) return null
  const n = nom.toLowerCase()
  const trouve = PHOTOS.find((p) => p.motsCles.some((mot) => n.includes(mot)))
  return trouve ? trouve.photo : null
}
