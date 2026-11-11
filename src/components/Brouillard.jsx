import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabaseClient'
import { formaterMontant, formaterDate, debutDuMois, aujourdHui, exporterCsv, exporterExcel, exporterPDF } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'
import logo from '../assets/logo-gulfcam.png'

export default function Brouillard({ titre, sousTitre, typesCompte, nomFichier }) {
  const [comptes, setComptes] = useState([])
  const [compteId, setCompteId] = useState('')
  const [transactions, setTransactions] = useState([])
  const [chargement, setChargement] = useState(true)
  const [filtreDebut, setFiltreDebut] = useState(debutDuMois())
  const [filtreFin, setFiltreFin] = useState(aujourdHui())

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('comptes').select('*').in('type_compte', typesCompte).eq('actif', true).order('nom')
      setComptes(data || [])
      if (data && data.length > 0) setCompteId(data[0].id)
    })()
  }, [typesCompte])

  useEffect(() => {
    if (!compteId) { setTransactions([]); return }
    (async () => {
      setChargement(true)
      const { data } = await recupererTout(() => supabase
        .from('transactions')
        .select('*, categories(nom, type_activite)')
        .eq('compte_id', compteId)
        .order('date_operation', { ascending: true })
        .order('created_at', { ascending: true }))
      setTransactions(data || [])
      setChargement(false)
    })()
  }, [compteId])

  const compte = comptes.find((c) => c.id === compteId)

  const { soldeOuverture, lignesPeriode, totalDebit, totalCredit, soldeFinal } = useMemo(() => {
    if (!compte) return { soldeOuverture: 0, lignesPeriode: [], totalDebit: 0, totalCredit: 0, soldeFinal: 0 }

    let solde = Number(compte.solde_initial)
    // Applique les mouvements antérieurs à la date de début pour obtenir le solde d'ouverture de la période
    transactions.forEach((t) => {
      if (t.date_operation < filtreDebut) {
        solde += t.sens === 'encaissement' ? Number(t.montant) : -Number(t.montant)
      }
    })
    const soldeOuverture = solde

    let totalDebit = 0, totalCredit = 0
    const lignesPeriode = transactions
      .filter((t) => t.date_operation >= filtreDebut && t.date_operation <= filtreFin)
      .map((t) => {
        if (t.sens === 'encaissement') { solde += Number(t.montant); totalCredit += Number(t.montant) }
        else { solde -= Number(t.montant); totalDebit += Number(t.montant) }
        return { ...t, soldeApres: solde }
      })

    return { soldeOuverture, lignesPeriode, totalDebit, totalCredit, soldeFinal: solde }
  }, [compte, transactions, filtreDebut, filtreFin])

  const entetesExport = ['Date', 'Pièce', 'Libellé', 'Catégorie', 'Débit', 'Crédit', 'Solde']
  const lignesExport = [
    ['', '', 'Solde d\'ouverture', '', '', '', soldeOuverture],
    ...lignesPeriode.map((l) => [
      l.date_operation, l.piece || '', l.libelle, l.categories?.nom || '',
      l.sens === 'decaissement' ? l.montant : '', l.sens === 'encaissement' ? l.montant : '', l.soldeApres
    ])
  ]

  const exporter = () => exporterCsv(`${nomFichier}_${compte?.nom || ''}_${filtreDebut}_${filtreFin}.csv`, entetesExport, lignesExport)

  const exporterExcelHandler = () => exporterExcel(`${nomFichier}_${compte?.nom || ''}_${filtreDebut}_${filtreFin}.xlsx`, [
    { nom: 'Brouillard', entetes: entetesExport, lignes: lignesExport }
  ])

  const exporterPdfHandler = () => exporterPDF(`${nomFichier}_${compte?.nom || ''}_${filtreDebut}_${filtreFin}.pdf`, `${titre} — ${compte?.nom || ''}`, [
    { titre: `Du ${filtreDebut} au ${filtreFin}`, entetes: entetesExport, lignes: lignesExport.map((l) => l.map((v, i) => (i >= 4 ? (v === '' ? '' : formaterMontant(v)) : v))) }
  ])

  return (
    <div>
      <div className="entete-impression" style={{ display: 'none', marginBottom: 20 }}>
        <img src={logo} alt="GULFCAM" style={{ width: 64, height: 64, objectFit: 'contain' }} />
        <div>
          <div style={{ fontWeight: 700, fontSize: 20 }}>GULFCAM SAS</div>
          <div style={{ fontSize: 13, color: '#555' }}>{titre} — édité le {formaterDate(aujourdHui())}</div>
        </div>
      </div>

      <h1 style={{ fontSize: 26 }} className="no-print">{titre}</h1>
      <div style={{ fontSize: 13, color: 'var(--encre-doux)' }} className="no-print">{sousTitre}</div>
      <div className="liegue-marque no-print" style={{ margin: '18px 0 24px' }} />

      <div className="carte no-print" style={{ padding: 16, marginBottom: 20, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ width: 240 }}>
          <label>Compte</label>
          <select value={compteId} onChange={(e) => setCompteId(e.target.value)}>
            {comptes.length === 0 && <option>Aucun compte disponible</option>}
            {comptes.map((c) => <option key={c.id} value={c.id}>{c.nom} — {c.etablissement}</option>)}
          </select>
        </div>
        <div style={{ width: 150 }}><label>Du</label><input type="date" value={filtreDebut} onChange={(e) => setFiltreDebut(e.target.value)} /></div>
        <div style={{ width: 150 }}><label>Au</label><input type="date" value={filtreFin} onChange={(e) => setFiltreFin(e.target.value)} /></div>
        <div style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
          <button onClick={exporterPdfHandler} className="btn btn-fantome">Exporter PDF</button>
          <button onClick={exporterExcelHandler} className="btn btn-fantome">Exporter Excel</button>
          <button onClick={exporter} className="btn btn-fantome">Exporter CSV</button>
          <button onClick={() => window.print()} className="btn btn-primaire">Imprimer</button>
        </div>
      </div>

      {!compte ? (
        <div className="carte" style={{ padding: 32, textAlign: 'center', color: 'var(--encre-doux)' }}>
          Aucun compte de ce type n'est enregistré. Ajoutez-en un dans la page Comptes.
        </div>
      ) : (
        <div className="carte" style={{ padding: 22 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{compte.nom}</div>
              <div style={{ fontSize: 12.5, color: 'var(--encre-doux)' }}>{compte.etablissement} · Période du {formaterDate(filtreDebut)} au {formaterDate(filtreFin)}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 11.5, color: 'var(--encre-doux)', textTransform: 'uppercase' }}>Solde d'ouverture</div>
              <div className="chiffre" style={{ fontSize: 16, fontWeight: 600 }}>{formaterMontant(soldeOuverture)}</div>
            </div>
          </div>

          {chargement ? (
            <div style={{ color: 'var(--encre-doux)' }}>Chargement…</div>
          ) : (
            <>
              <table>
                <thead>
                  <tr><th>Date</th><th>Pièce</th><th>Libellé</th><th>Catégorie</th><th>Débit</th><th>Crédit</th><th>Solde</th></tr>
                </thead>
                <tbody>
                  <tr>
                    <td colSpan={6} style={{ fontStyle: 'italic', color: 'var(--encre-doux)' }}>Solde d'ouverture au {formaterDate(filtreDebut)}</td>
                    <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(soldeOuverture)}</td>
                  </tr>
                  {lignesPeriode.length === 0 && (
                    <tr><td colSpan={7} style={{ textAlign: 'center', color: 'var(--encre-doux)', padding: 24 }}>Aucun mouvement sur cette période.</td></tr>
                  )}
                  {lignesPeriode.map((l) => (
                    <tr key={l.id}>
                      <td>{formaterDate(l.date_operation)}</td>
                      <td>{l.piece || '—'}</td>
                      <td>{l.libelle}</td>
                      <td>{l.categories?.nom || '—'}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--danger)' }}>{l.sens === 'decaissement' ? formaterMontant(l.montant) : ''}</td>
                      <td className="chiffre" style={{ textAlign: 'right', color: 'var(--succes)' }}>{l.sens === 'encaissement' ? formaterMontant(l.montant) : ''}</td>
                      <td className="chiffre" style={{ textAlign: 'right', fontWeight: 600 }}>{formaterMontant(l.soldeApres)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 28, marginTop: 18, paddingTop: 14, borderTop: '2px solid var(--encre)' }}>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--encre-doux)' }}>Total débit</div>
                  <div className="chiffre" style={{ fontWeight: 600, color: 'var(--danger)' }}>{formaterMontant(totalDebit)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--encre-doux)' }}>Total crédit</div>
                  <div className="chiffre" style={{ fontWeight: 600, color: 'var(--succes)' }}>{formaterMontant(totalCredit)}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', color: 'var(--encre-doux)' }}>Solde de clôture</div>
                  <div className="chiffre" style={{ fontWeight: 700, fontSize: 16 }}>{formaterMontant(soldeFinal)}</div>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
