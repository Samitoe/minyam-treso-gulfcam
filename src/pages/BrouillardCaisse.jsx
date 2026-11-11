import Brouillard from '../components/Brouillard'

export default function BrouillardCaisse() {
  return (
    <Brouillard
      titre="Brouillard de caisse"
      sousTitre="Journal chronologique des mouvements de caisse, avec solde progressif"
      typesCompte={['caisse']}
      nomFichier="brouillard_caisse"
    />
  )
}
