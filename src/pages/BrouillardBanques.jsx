import Brouillard from '../components/Brouillard'

export default function BrouillardBanques() {
  return (
    <Brouillard
      titre="Brouillard des banques"
      sousTitre="Journal chronologique des mouvements bancaires et mobile money, avec solde progressif"
      typesCompte={['banque', 'mobile_money']}
      nomFichier="brouillard_banques"
    />
  )
}
