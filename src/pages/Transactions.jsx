import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { useAuth } from '../context/AuthContext'
import { formaterMontant, formaterDate, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'
import { BadgeActivite } from '../components/BadgeRole'

const VIDE = { compte_id: '', categorie_id: '', date_operation: aujourdHui(), piece: '', libelle: '', sens: 'decaissement', montant: '' }
// Filtre par défaut volontairement très large ("depuis le début"), pour ne
// jamais donner l'impression que des transactions ont disparu — l'utilisateur
// peut toujours resserrer la période lui-même.
const DATE_MIN = '2000-01-01'

export default function Transactions() {
  const { peutSaisir } = useAuth()
  const [comptes, setComptes] = useState([])
  const [categories, setCategories] = useState([])
  const [transactions, setTransactions] = useState([])
  const [chargement, setChargement] = useState(true)
  const [formulaireOuvert, setFormulaireOuvert] = useState(false)
  const [modificationId, setModificationId] = useState(null)
  const [form, setForm] = useState(VIDE)
  const [erreur, setErreur] = useState('')

  const [filtreDebut, setFiltreDebut] = useState(DATE_MIN)
  const [filtreFin, setFiltreFin] = useState(aujourdHui())
  const [filtreCompte, setFiltreCompte] = useState('tous')
  const [filtreActivite, setFiltreActivite] = useState('toutes')
  const [recherche, setRecherche] = useState('')

  const charger = async () => {
    setChargement(true)
    const [{ data: c }, { data: cat }, { data: t }] = await Promise.all([
      supabase.from('comptes').select('id, nom, actif').eq('actif', true).order('nom'),
      supabase.from('categories').select('*').eq('actif', true).order('type_activite').order('ordre'),
      // .select() seul plafonne à 1000 lignes côté Supabase : paginer évite
      // que des transactions plus anciennes disparaissent silencieusement
      // de la liste une fois ce seuil dépassé.
      recupererTout(() => supabase.from('transactions').select('*, comptes(nom), categories(nom, type_activite)').order('date_operation', { ascending: false }).order('created_at', { ascending: false }))
    ])
    setComptes(c || [])
    setCategories(cat || [])
    setTransactions(t || [])
    setChargement(false)
  }

  useEffect(() => { charger() }, [])

  const soumettre = async (e) => {
    e.preventDefault()
    setErreur('')
    if (!form.compte_id) { setErreur('Sélectionnez un compte.'); return }
    const donnees = { ...form, montant: Number(form.montant), categorie_id: form.categorie_id || null }
    const { error } = modificationId
      ? await supabase.from('transactions').update(donnees).eq('id', modificationId)
      : await supabase.from('transactions').insert(donnees)
    if (error) setErreur(error.message)
    else { setForm(VIDE); setModificationId(null); setFormulaireOuvert(false); charger() }
  }

  const ouvrirModification = (t) => {
    setForm({
      compte_id: t.compte_id || '', categorie_id: t.categorie_id || '', date_operation: t.date_operation,
      piece: t.piece || '', libelle: t.libelle, sens: t.sens, montant: t.montant
    })
    setModificationId(t.id)
    setErreur('')
    setFormulaireOuvert(true)
  }

  const annulerFormulaire = () => {
    setForm(VIDE)
    setModificationId(null)
    setFormulaireOuvert(false)
    setErreur('')
  }

  const supprimer = async (id) => {
    if (!confirm('Supprimer cette transaction ?')) return
    const { error } = await supabase.from('transactions').delete().eq('id', id)
    if (error) alert("Suppression impossible : " + error.message)
    charger()
  }

  // Recherche libre : compare le texte saisi (insensible à la casse et aux
  // accents) au libellé, au n° de pièce, au nom du compte et à la catégorie,
  // pour retrouver une opération sans avoir à se souvenir de sa date exacte.
  const normaliser = (texte) => (texte || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

  const filtrees = useMemo(() => {
    const termes = normaliser(recherche).trim()
    // Pour la recherche par montant, on compare les chiffres seuls (sans
    // espaces ni séparateurs) : "6722506" ou "6 722 506" doivent tous deux
    // retrouver la transaction, qu'elle soit au débit ou au crédit.
    const termesChiffres = termes.replace(/[^0-9]/g, '')
    return transactions.filter((t) => {
      if (t.date_operation < filtreDebut || t.date_operation > filtreFin) return false
      if (filtreCompte !== 'tous' && t.compte_id !== filtreCompte) return false
      if (filtreActivite !== 'toutes' && t.categories?.type_activite !== filtreActivite) return false
      if (termes) {
        const champs = [t.libelle, t.piece, t.comptes?.nom, t.categories?.nom]
        const correspondTexte = champs.some((champ) => normaliser(champ).includes(termes))
        const correspondMontant = termesChiffres && String(Math.round(Number(t.montant))).includes(termesChiffres)
        if (!correspondTexte && !correspondMontant) return false
      }
      return true
    })
  }, [transactions, filtreDebut, filtreFin, filtreCompte, filtreActivite, recherche])

  const PAR_PAGE = 25
  const [page, setPage] = useState(1)
  useEffect(() => { setPage(1) }, [filtreDebut, filtreFin, filtreCompte, filtreActivite, recherche])
  const totalPages = Math.max(1, Math.ceil(filtrees.length / PAR_PAGE))
  const pageCourante = Math.min(page, totalPages)
  const transactionsAffichees = filtrees.slice((pageCourante - 1) * PAR_PAGE, pageCourante * PAR_PAGE)

  const totaux = useMemo(() => {
    let encaisse = 0, decaisse = 0
    filtrees.forEach((t) => { if (t.sens === 'encaissement') encaisse += Number(t.montant); else decaisse += Number(t.montant) })
    return { encaisse, decaisse, net: encaisse - decaisse }
  }, [filtrees])

  const exporter = () => {
    exporterCsv(
      `transactions_${filtreDebut}_${filtreFin}.csv`,
      ['Date', 'Compte', 'Catégorie', 'Activité', 'Libellé', 'Pièce', 'Sens', 'Montant'],
      filtrees.map((t) => [
        t.date_operation, t.comptes?.nom || '', t.categories?.nom || '', t.categories?.type_activite || '',
        t.libelle, t.piece || '', t.sens, t.montant
      ])
    )
  }

  const entetesExport = ['Date', 'Compte', 'Catégorie', 'Activité', 'Libellé', 'Pièce', 'Sens', 'Montant']
  const lignesExport = filtrees.map((t) => [
    t.date_operation, t.comptes?.nom || '', t.categories?.nom || '', t.categories?.type_activite || '',
    t.libelle, t.piece || '', t.sens, t.montant
  ])

  const exporterExcelHandler = () => exporterExcel(`transactions_${filtreDebut}_${filtreFin}.xlsx`, [
    { nom: 'Transactions', entetes: entetesExport, lignes: lignesExport }
  ])

  const exporterPdfHandler = () => exporterPDF(`transactions_${filtreDebut}_${filtreFin}.pdf`, 'Transactions', [
    { titre: `Du ${filtreDebut} au ${filtreFin}`, entetes: entetesExport, lignes: lignesExport.map((l) => l.map((v, i) => (i === 7 ? formaterMontant(v) : v))) }
  ])

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: 26 }}>Transactions</h1>
          <div style={{ fontSize: 13, color: 'var(--encre-doux)' }}>Encaissements et décaissements réalisés</div>
        </div>
        {peutSaisir && (
          <button className="btn btn-primaire" onClick={() => (formulaireOuvert ? annulerFormulaire() : setFormulaireOuvert(true))}>
            {formulaireOuvert ? 'Annuler' : '+ Nouvelle opération'}
          </button>
        )}
      </div>

      <div className="liegue-marque" style={{ margin: '18px 0 24px' }} />

      {formulaireOuvert && peutSaisir && (
        <form onSubmit={soumettre} className="carte" style={{ padding: 22, marginBottom: 24, display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
          {modificationId && (
            <div style={{ gridColumn: '1 / -1', fontSize: 12.5, color: 'var(--encre-doux)' }}>Modification d'une opération existante.</div>
          )}
          <div>
            <label>Compte</label>
            <select required value={form.compte_id} onChange={(e) => setForm({ ...form, compte_id: e.target.value })}>
              <option value="">Sélectionner…</option>
              {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
            </select>
          </div>
          <div>
            <label>Date</label>
            <input type="date" required value={form.date_operation} onChange={(e) => setForm({ ...form, date_operation: e.target.value })} />
          </div>
          <div>
            <label>Sens</label>
            <select value={form.sens} onChange={(e) => setForm({ ...form, sens: e.target.value })}>
              <option value="encaissement">Encaissement</option>
              <option value="decaissement">Décaissement</option>
            </select>
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label>Libellé</label>
            <input required value={form.libelle} onChange={(e) => setForm({ ...form, libelle: e.target.value })} placeholder="Ex. Règlement client — station Bonabéri" />
          </div>
          <div>
            <label>Catégorie</label>
            <select value={form.categorie_id} onChange={(e) => setForm({ ...form, categorie_id: e.target.value })}>
              <option value="">Non catégorisé</option>
              <optgroup label="Exploitation">
                {categories.filter((c) => c.type_activite === 'exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </optgroup>
              <optgroup label="Hors exploitation">
                {categories.filter((c) => c.type_activite === 'hors_exploitation').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </optgroup>
              <optgroup label="Charges de structure">
                {categories.filter((c) => c.type_activite === 'structure').map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
              </optgroup>
            </select>
          </div>
          <div>
            <label>N° pièce (optionnel)</label>
            <input value={form.piece} onChange={(e) => setForm({ ...form, piece: e.target.value })} placeholder="Ex. BC-2026-0417" />
          </div>
          <div>
            <label>Montant (FCFA)</label>
            <input type="number" step="1" min="1" required value={form.montant} onChange={(e) => setForm({ ...form, montant: e.target.value })} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <button className="btn btn-primaire" style={{ width: '100%', justifyContent: 'center' }}>
              {modificationId ? "Enregistrer les modifications" : "Enregistrer l'opération"}
            </button>
          </div>
          {erreur && <div style={{ gridColumn: '1 / -1', color: 'var(--danger)', fontSize: 13.5 }}>{erreur}</div>}
        </form>
      )}

      <div className="carte no-print" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ width: 230 }}>
          <label>Rechercher</label>
          <div style={{ position: 'relative' }}>
            <input
              value={recherche}
              onChange={(e) => setRecherche(e.target.value)}
              placeholder="Libellé, pièce, compte, catégorie, montant…"
              style={{ paddingRight: recherche ? 30 : 12 }}
            />
            {recherche && (
              <button
                type="button"
                onClick={() => setRecherche('')}
                title="Effacer la recherche"
                style={{ position: 'absolute', right: 4, top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--encre-doux)', fontSize: 16, lineHeight: 1, padding: 4, cursor: 'pointer' }}
              >×</button>
            )}
          </div>
        </div>
        <div style={{ width: 150 }}><label>Du</label><input type="date" value={filtreDebut} onChange={(e) => setFiltreDebut(e.target.value)} /></div>
        <div style={{ width: 150 }}><label>Au</label><input type="date" value={filtreFin} onChange={(e) => setFiltreFin(e.target.value)} /></div>
        <div style={{ width: 200 }}>
          <label>Compte</label>
          <select value={filtreCompte} onChange={(e) => setFiltreCompte(e.target.value)}>
            <option value="tous">Tous les comptes</option>
            {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom}</option>)}
          </select>
        </div>
        <div style={{ width: 190 }}>
          <label>Activité</label>
          <select value={filtreActivite} onChange={(e) => setFiltreActivite(e.target.value)}>
            <option value="toutes">Toutes</option>
            <option value="exploitation">Exploitation</option>
            <option value="hors_exploitation">Hors exploitation</option>
            <option value="structure">Charges de structure</option>
          </select>
        </div>
        <button onClick={exporterPdfHandler} className="btn btn-fantome" style={{ marginLeft: 'auto' }}>Exporter PDF</button>
        <button onClick={exporterExcelHandler} className="btn btn-fantome">Exporter Excel</button>
        <button onClick={exporter} className="btn btn-fantome">Exporter CSV</button>
        <button onClick={() => window.print()} className="btn btn-primaire">🖶 Imprimer</button>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
        <div className="carte" style={{ padding: '12px 18px', background: 'var(--marque-vert-profond)', border: '4px solid white' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)' }}>Encaissements</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.encaisse)}</div>
        </div>
        <div className="carte" style={{ padding: '12px 18px', background: 'var(--danger)', border: '4px solid white' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(255,255,255,0.82)' }}>Décaissements</div>
          <div className="chiffre" style={{ fontSize: 17, color: 'white', fontWeight: 600 }}>{formaterMontant(totaux.decaisse)}</div>
        </div>
        <div className="carte" style={{ padding: '12px 18px', background: 'var(--marque-jaune-fond)', border: '4px solid white' }}>
          <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'rgba(30,36,34,0.72)', fontWeight: 600 }}>Solde net</div>
          <div className="chiffre" style={{ fontSize: 17, fontWeight: 600, color: totaux.net >= 0 ? 'var(--succes)' : 'var(--danger)' }}>{formaterMontant(totaux.net)}</div>
        </div>
      </div>

      <div className="carte">
        {chargement ? (
          <div style={{ padding: 22, color: 'var(--encre-doux)' }}><span className="chargement-spin"></span>Chargement…</div>
        ) : filtrees.length === 0 ? (
          <div style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>Aucune transaction pour ces filtres.</div>
        ) : (
          <table className="tableau-compact">
            <thead>
              <tr>
                <th>Date</th><th>Libellé</th><th>Compte</th><th>Catégorie</th><th style={{ textAlign: 'right' }}>Montant</th>
                {peutSaisir && <th></th>}
              </tr>
            </thead>
            <tbody>
              {transactionsAffichees.map((t) => (
                <tr key={t.id}>
                  <td>{formaterDate(t.date_operation)}</td>
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.libelle}</div>
                    {t.piece && <div style={{ fontSize: 11.5, color: 'var(--encre-doux)' }}>Pièce {t.piece}</div>}
                  </td>
                  <td>{t.comptes?.nom || '—'}</td>
                  <td>
                    {t.categories ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                        <span>{t.categories.nom}</span>
                        <BadgeActivite type={t.categories.type_activite} />
                      </div>
                    ) : <span style={{ color: 'var(--encre-doux)' }}>—</span>}
                  </td>
                  <td className="chiffre" style={{ textAlign: 'right', color: t.sens === 'encaissement' ? 'var(--succes)' : 'var(--danger)', fontWeight: 600 }}>
                    {t.sens === 'encaissement' ? '+' : '−'}{formaterMontant(t.montant)}
                  </td>
                  {peutSaisir && (
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button onClick={() => ouvrirModification(t)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, marginRight: 6 }}>
                        Modifier
                      </button>
                      <button onClick={() => supprimer(t.id)} className="btn btn-fantome" style={{ padding: '5px 10px', fontSize: 12.5, color: 'var(--danger)', borderColor: 'var(--danger)' }}>
                        Supprimer
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {filtrees.length > 0 && (
          <div className="no-print" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderTop: '1px solid var(--bordure)', fontSize: 12.5, color: 'var(--encre-doux)' }}>
            <span>
              {(pageCourante - 1) * PAR_PAGE + 1}–{Math.min(pageCourante * PAR_PAGE, filtrees.length)} sur {filtrees.length} transaction{filtrees.length > 1 ? 's' : ''}
            </span>
            {totalPages > 1 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={pageCourante === 1} className="btn btn-fantome" style={{ padding: '5px 12px', fontSize: 12.5, opacity: pageCourante === 1 ? 0.4 : 1 }}>← Précédent</button>
                <span>Page {pageCourante} / {totalPages}</span>
                <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={pageCourante === totalPages} className="btn btn-fantome" style={{ padding: '5px 12px', fontSize: 12.5, opacity: pageCourante === totalPages ? 0.4 : 1 }}>Suivant →</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
