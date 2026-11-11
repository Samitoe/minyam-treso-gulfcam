import { Routes, Route } from 'react-router-dom'
import RouteProtegee from './components/RouteProtegee'
import Mise from './components/Mise'
import Connexion from './pages/Connexion'
import TableauDeBord from './pages/TableauDeBord'
import Comptes from './pages/Comptes'
import Transactions from './pages/Transactions'
import Previsions from './pages/Previsions'
import PrevisionsLongTerme from './pages/PrevisionsLongTerme'
import Emprunts from './pages/Emprunts'
import Cautions from './pages/Cautions'
import DepotsATerme from './pages/DepotsATerme'
import LettresCredit from './pages/LettresCredit'
import BrouillardCaisse from './pages/BrouillardCaisse'
import BrouillardBanques from './pages/BrouillardBanques'
import Categories from './pages/Categories'
import AdminUtilisateurs from './pages/AdminUtilisateurs'

export default function App() {
  return (
    <Routes>
      <Route path="/connexion" element={<Connexion />} />

      <Route path="/" element={<RouteProtegee><Mise><TableauDeBord /></Mise></RouteProtegee>} />
      <Route path="/comptes" element={<RouteProtegee><Mise><Comptes /></Mise></RouteProtegee>} />
      <Route path="/transactions" element={<RouteProtegee><Mise><Transactions /></Mise></RouteProtegee>} />
      <Route path="/previsions" element={<RouteProtegee><Mise><Previsions /></Mise></RouteProtegee>} />
      <Route path="/previsions-long-terme" element={<RouteProtegee><Mise><PrevisionsLongTerme /></Mise></RouteProtegee>} />
      <Route path="/emprunts" element={<RouteProtegee><Mise><Emprunts /></Mise></RouteProtegee>} />
      <Route path="/cautions" element={<RouteProtegee><Mise><Cautions /></Mise></RouteProtegee>} />
      <Route path="/depots-a-terme" element={<RouteProtegee><Mise><DepotsATerme /></Mise></RouteProtegee>} />
      <Route path="/lettres-credit" element={<RouteProtegee><Mise><LettresCredit /></Mise></RouteProtegee>} />
      <Route path="/brouillard-caisse" element={<RouteProtegee><Mise><BrouillardCaisse /></Mise></RouteProtegee>} />
      <Route path="/brouillard-banques" element={<RouteProtegee><Mise><BrouillardBanques /></Mise></RouteProtegee>} />
      <Route path="/categories" element={<RouteProtegee reserveAdmin><Mise><Categories /></Mise></RouteProtegee>} />
      <Route path="/admin/utilisateurs" element={<RouteProtegee reserveAdmin><Mise><AdminUtilisateurs /></Mise></RouteProtegee>} />
    </Routes>
  )
}
