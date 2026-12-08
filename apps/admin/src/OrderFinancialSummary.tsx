import { useEffect, useState } from 'react'
import { formatMxn } from './money'

type Summary = {
  salesSubtotal: string
  purchaseSubtotal: string
  receivedPurchaseSubtotal: string
  pendingPurchaseSubtotal: string
  invoiced: string
  collected: string
  receivable: string
}

export function OrderFinancialSummary({ orderId, revision, onExpired, onBalance }: {
  orderId: string
  revision: number
  onExpired: () => Promise<void>
  onBalance: (balance: string | undefined) => void
}) {
  const [attempt, setAttempt] = useState(0)
  const [summary, setSummary] = useState<Summary>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setError(false)
    fetch('/api/orders/' + orderId + '/financial-summary', { cache: 'no-store', signal: request.signal })
      .then(async response => {
        if (response.status === 401 && !request.signal.aborted) return await onExpired()
        if (!response.ok) throw new Error()
        const result: Summary = await response.json()
        if (request.signal.aborted) return
        setSummary(result)
        onBalance(result.receivable)
      }).catch(() => {
        if (!request.signal.aborted) { setError(true); onBalance(undefined) }
      })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [attempt, onExpired, orderId, revision, onBalance])

  return <section className="catalog-filters" aria-labelledby="order-financial-title">
    <h2 className="catalog-form-title" id="order-financial-title">Resumen financiero del pedido</h2>
    {loading ? <p role="status">Consultando importes del pedido.</p> : error ? <>
      <p role="alert">No se pudo consultar el resumen financiero.</p>
      <button className="secondary" type="button" onClick={() => setAttempt(value => value + 1)}>Reintentar consulta</button>
    </> : summary && <>
      <dl className="receivables-summary">
        <div><dt>Subtotal del pedido</dt><dd>{formatMxn(summary.salesSubtotal)}</dd></div>
        <div><dt>Facturado</dt><dd>{formatMxn(summary.invoiced)}</dd></div>
        <div><dt>Cobrado</dt><dd>{formatMxn(summary.collected)}</dd></div>
        <div><dt>Saldo por cobrar</dt><dd>{formatMxn(summary.receivable)}</dd></div>
      </dl>
      <h3>Compras ligadas al pedido</h3>
      <dl className="receivables-summary">
        <div><dt>Subtotal de compras</dt><dd>{formatMxn(summary.purchaseSubtotal)}</dd></div>
        <div><dt>Costo de mercancía recibida</dt><dd>{formatMxn(summary.receivedPurchaseSubtotal)}</dd></div>
        <div><dt>Costo de mercancía por recibir</dt><dd>{formatMxn(summary.pendingPurchaseSubtotal)}</dd></div>
      </dl>
      <button className="secondary" type="button" onClick={() => setAttempt(value => value + 1)}>Actualizar resumen</button>
    </>}
  </section>
}
