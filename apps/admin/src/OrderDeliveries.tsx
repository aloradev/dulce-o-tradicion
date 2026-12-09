import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'

type Line = {
  id: string; sku: string; productName: string
  ordered: number; delivered: number; pending: number; reserved: number; deliverable: number
}
type Delivery = {
  id: string; number: number; deliveredAt: string; recipient: string; notes: string | null
  lines: { salesOrderLineId: string; sku: string; productName: string; quantity: number }[]
}
type DeliveryPage = { lines: Line[]; items: Delivery[]; hasNext: boolean }
export type DeliveryProgress = { ordered: number; delivered: number; pending: number; deliverable: number }
type Draft = { id: string; recipient: string; notes: string; lines: { salesOrderLineId: string; quantity: number }[] }
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Cancun' })
const units = new Intl.NumberFormat('es-MX')

export function OrderDeliveries({ orderId, stockRevision, onStockChange, onExpired, onProgress, ref }: {
  orderId: string
  stockRevision: number
  onStockChange: () => void
  onExpired: () => Promise<void>
  onProgress: (progress: DeliveryProgress | undefined) => void
  ref?: Ref<{ start: () => void }>
}) {
  const endpoint = '/api/delivery-orders/' + orderId + '/deliveries'
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<DeliveryPage>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [requestId, setRequestId] = useState<string>()
  const [editedRequest, setEditedRequest] = useState<string>()
  useDraftGuard(!!requestId && requestId === editedRequest)
  const [retry, setRetry] = useState<Draft>()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const recipientInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + page, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const result: DeliveryPage = await response.json()
      if (request.signal.aborted) return
      setData(result)
      onProgress(result.lines.reduce((total, line) => ({
        ordered: total.ordered + line.ordered,
        delivered: total.delivered + line.delivered,
        pending: total.pending + line.pending,
        deliverable: total.deliverable + line.deliverable,
      }), { ordered: 0, delivered: 0, pending: 0, deliverable: 0 }))
    }).catch(() => {
      if (!request.signal.aborted) { setLoadError(true); onProgress(undefined) }
    })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [endpoint, page, revision, stockRevision, onExpired, onProgress])

  function close() {
    setRequestId(undefined)
    setRetry(undefined)
    setError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!requestId || !data || saving) return
    const form = new FormData(event.currentTarget)
    const draft: Draft = retry ?? {
      id: requestId,
      recipient: String(form.get('recipient')).trim(),
      notes: String(form.get('notes')).trim(),
      lines: data.lines.map(line => ({ salesOrderLineId: line.id, quantity: Number(form.get(line.id)) }))
        .filter(line => line.quantity > 0),
    }
    if (!draft.recipient || !draft.lines.length) {
      setError('Captura quién recibió y al menos una cantidad entregada.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      setRetry(draft)
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(draft),
      })
      if (response.status === 401) return await onExpired()
      if (response.status >= 500) throw new TypeError()
      if (!response.ok) {
        setRetry(undefined)
        const result: { message?: string; errors?: Record<string, string[]> } =
          response.headers.get('Content-Type')?.includes('json') ? await response.json() : {}
        throw new Error(result.message ?? (result.errors ? Object.values(result.errors).flat().join(' ') :
          'No se pudo registrar la entrega.'))
      }
      const delivery: { number: number } = await response.json()
      setNotice('Entrega ' + delivery.number + ' registrada.')
      close()
      setPage(1)
      onStockChange()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar la entrega. Reintenta para verificar el mismo registro.')
    } finally { setSaving(false) }
  }

  const lines = data?.lines ?? []
  const complete = lines.length > 0 && lines.every(line => line.pending === 0)
  const canDeliver = lines.some(line => line.deliverable > 0)
  const canComplete = canDeliver && lines.every(line => line.deliverable >= line.pending)

  function start() {
    if (requestId) {
      if (recipientInput.current?.disabled) heading.current?.focus()
      else recipientInput.current?.focus()
    } else if (canDeliver && !loading && !loadError) {
      setNotice('')
      setRequestId(crypto.randomUUID())
    }
  }
  useImperativeHandle(ref, () => ({ start }))

  return <section className="catalog-filters order-deliveries" aria-labelledby="order-deliveries-title">
    <h2 className="catalog-form-title" id="order-deliveries-title" ref={heading} tabIndex={-1}>Entregas</h2>
    {notice && <p role="status">{notice}</p>}
    {loading && !requestId ? <p role="status">Consultando entregas.</p> : loadError && !requestId ? <>
      <p role="alert">No se pudieron consultar las entregas.</p>
      <button className="secondary" onClick={() => setRevision(previous => previous + 1)}>Reintentar</button>
    </> : data && <>
      {requestId ? <form className="customer-form catalog-filters" onSubmit={save} onChange={() => setEditedRequest(requestId)}>
        <h3>Registrar entrega</h3>
        <label>Quién recibió<input ref={recipientInput} name="recipient" autoFocus maxLength={160} required disabled={saving || !!retry}/></label>
        <label className="quote-notes">Observaciones (opcional)
          <textarea name="notes" maxLength={500} rows={3} disabled={saving || !!retry}/>
        </label>
        {canComplete && <div className="customer-actions">
          <button type="button" className="secondary" disabled={saving || !!retry} onClick={event => {
            const form = event.currentTarget.form
            for (const line of lines) {
              const input = form?.elements.namedItem(line.id)
              if (input instanceof HTMLInputElement) input.value = String(line.pending)
            }
            setEditedRequest(requestId)
            setError('')
          }}>Capturar todas las unidades pendientes</button>
        </div>}
        <ul className="customer-list delivery-form-lines">{lines.filter(line => line.deliverable > 0).map(line => <li className="quote-line" key={line.id}>
          <div><strong>{line.productName}</strong><p>{line.sku} · Listas para entregar {units.format(line.deliverable)}</p></div>
          <label>Unidades entregadas
            <input name={line.id} aria-label={'Unidades entregadas de ' + line.productName} type="number" inputMode="numeric" min={0}
              max={line.deliverable} step={1} defaultValue={0} disabled={saving || !!retry}/>
          </label>
        </li>)}</ul>
        {error && <p role="alert">{error}</p>}
        <div className="customer-actions">
          <button disabled={saving}>{saving ? 'Registrando…' : retry ? 'Reintentar registro' : 'Confirmar entrega'}</button>
          {!retry && <button className="secondary" type="button" disabled={saving} onClick={close}>Cancelar</button>}
          <button className="secondary" type="button" disabled={saving} onClick={() => {
            close(); setPage(1); setRevision(previous => previous + 1); onStockChange()
          }}>Consultar historial y saldos</button>
        </div>
      </form> : <>
        <p>{complete ? 'Pedido entregado en su totalidad.' : canDeliver ?
          'Registra las unidades que recibió el cliente. Se descontarán del inventario.' :
          'No hay unidades disponibles para este pedido. Consulta las existencias y reservas en almacén.'}</p>
        {canDeliver && <button className="catalog-filters" type="button" onClick={start}>Registrar entrega</button>}
        <ul className="customer-list">{lines.map(line => <li key={line.id}>
          <div><strong>{line.productName}</strong>
            <p>{line.sku} · Entregadas {units.format(line.delivered)} de {units.format(line.ordered)} · Pendientes {units.format(line.pending)} · Reservadas {units.format(line.reserved)}</p>
            {line.pending > 0 && <p>Listas para entregar {units.format(line.deliverable)}</p>}
          </div>
        </li>)}</ul>
        <h3 className="catalog-form-title catalog-filters">Historial</h3>
        {data.items.length === 0 ? <p>Aún no hay entregas registradas.</p> :
          <ul className="customer-list">{data.items.map(delivery => <li key={delivery.id}>
            <div>
              <strong>Entrega {delivery.number} · Recibió {delivery.recipient}</strong>
              <p>{date.format(new Date(delivery.deliveredAt))}</p>
              {delivery.notes && <p>{delivery.notes}</p>}
              <p>{delivery.lines.map(line => `${line.productName} · ${units.format(line.quantity)} u.`).join(' / ')}</p>
            </div>
          </li>)}</ul>}
        {(page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de entregas">
          <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span aria-live="polite">Página {page}</span>
          <button className="secondary" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
