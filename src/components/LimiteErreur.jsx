import { Component } from 'react'

// Sans ceci, une exception JS pendant le rendu d'une page (donnée corrompue,
// champ inattendu venant de la base, etc.) remonte jusqu'à React et vide tout
// l'écran — sans message, sans menu, sans rien à cliquer. Cette limite
// d'erreur rattrape le plantage au niveau de l'application entière et affiche
// un message exploitable (avec le détail technique) à la place d'une page
// blanche silencieuse.
export default class LimiteErreur extends Component {
  constructor(props) {
    super(props)
    this.state = { erreur: null }
  }

  static getDerivedStateFromError(erreur) {
    return { erreur }
  }

  componentDidCatch(erreur, info) {
    console.error('Erreur applicative interceptée :', erreur, info)
  }

  render() {
    if (this.state.erreur) {
      return (
        <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <div className="carte" style={{ maxWidth: 560, padding: 28, textAlign: 'center' }}>
            <div style={{ fontSize: 17, fontWeight: 600, marginBottom: 10 }}>Une erreur est survenue sur cette page</div>
            <div style={{ fontSize: 13.5, color: 'var(--encre-doux)', marginBottom: 16 }}>
              Essayez de revenir au tableau de bord ou de recharger la page. Si le problème persiste, transmettez le message technique ci-dessous.
            </div>
            <div style={{ fontSize: 11.5, fontFamily: 'monospace', color: 'var(--danger)', background: 'var(--danger-fond)', padding: 10, borderRadius: 8, marginBottom: 18, textAlign: 'left', overflowX: 'auto' }}>
              {String(this.state.erreur?.message || this.state.erreur)}
            </div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button className="btn btn-fantome" onClick={() => { this.setState({ erreur: null }); window.location.hash = '#/' }}>Retour au tableau de bord</button>
              <button className="btn btn-primaire" onClick={() => window.location.reload()}>Recharger la page</button>
            </div>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
