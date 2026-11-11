import { useEffect, useState } from 'react'
import { supabase } from '../supabaseClient'
import { formaterMontant, aujourdHui } from '../lib/format'
import { recupererTout } from '../lib/supabasePagination'

export default function AlerteCaisse() {
  const [comptesNegatifs, setComptesNegatifs] = useState([])
  const [pret, setPret] = useState(false)

  useEffect(() => {
    let actif = true
    ;(async () => {
      const { data: comptes } = await supabase.from('comptes').select('id, nom, solde_initial').eq('type_compte', 'caisse').eq('actif', true)
      if (!comptes || comptes.length === 0) { if (actif) { setComptesNegatifs([]); setPret(true) } ; return }

      const ids = comptes.map((c) => c.id)
      const auj = aujourdHui()
      const { data: transactions } = await recupererTout(() => supabase
        .from('transactions')
        .select('compte_id, date_operation, sens, montant')
        .in('compte_id', ids)
        .lte('date_operation', auj))

      const soldes = comptes.map((c) => {
        let solde = Number(c.solde_initial)
        ;(transactions || []).filter((t) => t.compte_id === c.id).forEach((t) => {
          solde += t.sens === 'encaissement' ? Number(t.montant) : -Number(t.montant)
        })
        return { ...c, solde }
      })

      if (actif) {
        setComptesNegatifs(soldes.filter((c) => c.solde < 0))
        setPret(true)
      }
    })()
    return () => { actif = false }
  }, [])

  if (!pret || comptesNegatifs.length === 0) return null

  return (
    <div
      className="no-print alerte-clignotante"
      style={{
        background: 'var(--danger-fond)',
        border: '1px solid #E8A6A0',
        color: 'var(--danger)',
        borderRadius: 10,
        padding: '11px 18px',
        marginBottom: 18,
        fontSize: 13.5,
        fontWeight: 600,
        display: 'flex',
        alignItems: 'center',
        gap: 8
      }}
    >
      <span>⚠</span>
      <span>
        Solde de caisse négatif — {comptesNegatifs.map((c) => `${c.nom} : ${formaterMontant(c.solde)}`).join(' · ')}
      </span>
    </div>
  )
}
