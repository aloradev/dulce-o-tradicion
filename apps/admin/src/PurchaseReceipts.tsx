import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'

type PurchaseLine = { id: string; sku: string; productName: string; quantity: number; received: number }
type Receipt = {
  id: string; number: number; receivedAt: string; reference: string | null
  lines: { purchaseLineId: string; sku: string; productName: string; quantity: number }[]
}
type ReceiptPage = { items: Receipt[]; hasNext: boolean }
const localDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Cancun' })

export function PurchaseReceipts({ purchaseId, lines, onExpired, onRefresh }: {
  purchaseId: string
  lines: PurchaseLine[]
  onExpired: () => Promise<void>
  onRefresh: (notice?: string) => void
}) {
  const [page, setPage] = useState({ number: 1 })
  const [history, setHistory] = useState<ReceiptPage>()
  const [requestId, setRequestId] = useState<string>()
  const [editedRequest, setEditedRequest] = useState<string>()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const endpoint = '/api/purchases/' + purchaseId + '/receipts'
  const pendingLines = lines.filter(line => line.received < line.quantity)
  useDraftGuard(!!requestId && requestId === editedRequest)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + page.number, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401 && !controller.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const result: ReceiptPage = await response.json()
      if (!controller.signal.aborted) setHistory(result)
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [endpoint, page, onExpired])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!requestId || saving) return
    const data = new FormData(event.currentTarget)
    const receivedLines = pendingLines.flatMap(line => {
      const quantity = Number(data.get(line.id))
      return quantity > 0 ? [{ purchaseLineId: line.id, quantity }] : []
    })
    if (receivedLines.length === 0) { setError('Captura al menos una cantidad recibida.'); return }
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ id: requestId, reference: data.get('reference'), lines: receivedLines }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const result: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (result.errors) throw new Error(Object.values(result.errors).flat().join(' '))
        if (result.message) throw new Error(result.message)
      }
      if (!response.ok) throw new Error('No se pudo registrar la recepción.')
      const receipt: { number: number } = await response.json()
      onRefresh('Recepción ' + receipt.number + ' registrada.')
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  return <section className="catalog-filters" aria-labelledby="receipts-title">
    <h2 className="catalog-form-title" id="receipts-title" ref={heading} tabIndex={-1}>Recepciones</h2>
    {requestId ? <form className="catalog-filters" onSubmit={save} onChange={() => setEditedRequest(requestId)}>
      <h3>Nueva recepción</h3>
      <label className="quote-notes">Referencia de remisión (opcional)
        <input maxLength={160} name="reference" autoFocus disabled={saving}/>
      </label>
      <ul className="customer-list purchase-lines">{pendingLines.map(line => <li key={line.id}>
        <div><strong>{line.productName}</strong><p>{line.sku} · {line.quantity - line.received} pendientes</p></div>
        <label>Recibidas de {line.sku}
          <input name={line.id} type="number" min={1} max={line.quantity - line.received} disabled={saving}/>
        </label>
      </li>)}</ul>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions purchase-receipt-actions">
        <button disabled={saving}>{saving ? 'Registrando…' : 'Guardar recepción'}</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => {
          setRequestId(undefined); setError(''); requestAnimationFrame(() => heading.current?.focus())
        }}>Cancelar</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => {
          if (window.confirm('¿Descartar esta captura y consultar las cantidades vigentes?')) onRefresh()
        }}>Actualizar compra</button>
      </div>
    </form> : pendingLines.length ?
      <button className="purchase-action" onClick={() => { setError(''); setRequestId(crypto.randomUUID()) }}>Registrar recepción</button> :
      <p role="status">Compra recibida por completo.</p>}
    {loading ? <p role="status">Consultando recepciones…</p> : loadError ? <>
      <p role="alert">No se pudo consultar el historial de recepciones.</p>
      <button className="secondary" onClick={() => setPage({ ...page })}>Reintentar</button>
    </> : history && <>
      {!history.items.length ? <p>Aún no hay recepciones registradas.</p> :
        <ul className="customer-list">{history.items.map(receipt => <li key={receipt.id}>
          <div>
            <strong>Recepción {receipt.number}</strong>
            <p>{localDate.format(new Date(receipt.receivedAt))}{receipt.reference && ' · ' + receipt.reference}</p>
            <ul>{receipt.lines.map(line => <li key={line.purchaseLineId} className="receipt-history-line">
              {line.sku} · {line.productName} · {line.quantity} u.
            </li>)}</ul>
          </div>
        </li>)}</ul>}
      {(history.hasNext || page.number > 1) && <nav className="customer-actions" aria-label="Páginas de recepciones">
        <button className="secondary" disabled={page.number === 1} onClick={() => setPage({ number: page.number - 1 })}>Anterior</button>
        <span aria-live="polite">Página {page.number}</span>
        <button className="secondary" disabled={!history.hasNext} onClick={() => setPage({ number: page.number + 1 })}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
