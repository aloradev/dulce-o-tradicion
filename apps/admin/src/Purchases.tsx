import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Picker } from './ClientPrices'
import { readCsrfToken } from './session'
import { PurchaseReceipts } from './PurchaseReceipts'
import { useConfirmDiscard, useDraftGuard } from './draftGuard'
import { ResponsiveTable } from './ResponsiveTable'

type OrderOption = { id: string; number: number; customerName: string; active: boolean }
type SupplierOption = { id: string; legalName: string; tradeName: string | null; active: boolean }
type Pending = { id: string; sku: string; productName: string; pending: number }
type PurchaseRow = { id: string; number: number; supplierName: string; orderNumber: number; subtotal: number }
type Purchase = PurchaseRow & {
  supplierReference: string | null
  lines: { id: string; sku: string; productName: string; quantity: number; unitCost: number; received: number }[]
}
type Page = { items: PurchaseRow[]; hasNext: boolean }
const base = '/api/purchases'
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' })

function PurchaseForm({ onExpired, onCreated, onCancel }: {
  onExpired: () => Promise<void>
  onCreated: (id: string) => void
  onCancel: () => void
}) {
  const [id] = useState(() => crypto.randomUUID())
  const [order, setOrder] = useState<OrderOption>()
  const [supplier, setSupplier] = useState<SupplierOption>()
  const [pending, setPending] = useState<Pending[]>()
  const [draft, setDraft] = useState<Partial<Record<string, { quantity: string; unitCost: string }>>>({})
  const [reference, setReference] = useState('')
  const [revision, setRevision] = useState(0)
  const [loading, setLoading] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const step = useRef<HTMLHeadingElement>(null)
  const orderId = order?.id
  const supplierName = supplier?.tradeName || supplier?.legalName

  function focusStep() { requestAnimationFrame(() => step.current?.focus()) }

  useEffect(() => {
    if (!orderId) return
    const request = new AbortController()
    setLoading(true)
    setUnavailable(false)
    fetch(base + '/orders/' + orderId, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const results: Pending[] = await response.json()
      if (!request.signal.aborted) setPending(results)
    }).catch(() => { if (!request.signal.aborted) setUnavailable(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [orderId, revision, onExpired])

  function setLine(lineId: string, change: Partial<{ quantity: string; unitCost: string }>) {
    setDraft(previous => ({
      ...previous,
      [lineId]: { ...(previous[lineId] ?? { quantity: '', unitCost: '' }), ...change },
    }))
  }
  const lines = (pending ?? []).flatMap(line => {
    const entry = draft[line.id]
    return entry && Number(entry.quantity) > 0 ?
      [{ salesOrderLineId: line.id, quantity: Number(entry.quantity), unitCost: Number(entry.unitCost) }] : []
  })
  const hasDraft = !!reference || Object.values(draft).some(line => !!(line?.quantity || line?.unitCost))
  useDraftGuard(hasDraft)
  const subtotal = lines.reduce((total, line) => total + line.quantity * line.unitCost, 0)
  const unavailableIds = pending ? Object.keys(draft).filter(lineId => Number(draft[lineId]?.quantity) > 0 &&
    !pending.some(line => line.id === lineId)) : []

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || loading || unavailable || !order || !supplier || !lines.length || unavailableIds.length) return
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(base, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ id, salesOrderId: order.id, supplierId: supplier.id, supplierReference: reference, lines }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const result: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (result.errors) throw new Error(Object.values(result.errors).flat().join(' '))
        if (result.message) throw new Error(result.message)
      }
      if (!response.ok) throw new Error('No se pudo registrar la compra.')
      const result: { id: string } = await response.json()
      onCreated(result.id)
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  return <>
    <h2 className="catalog-form-title" ref={step} tabIndex={-1}>{!order ? 'Selecciona un pedido de cliente' :
      !supplier ? 'Selecciona un proveedor' : 'Partidas de la compra'}</h2>
    {order && <p>Pedido {order.number} · {order.customerName}</p>}
    {supplierName && <p>Proveedor · {supplierName}</p>}
    {error && <p role="alert">{error}</p>}
    {!order ? <Picker<OrderOption> label="Buscar pedido por folio o cliente" path={base + '/orders'} onExpired={onExpired}
      describe={item => 'Pedido ' + item.number + ' · ' + item.customerName}
      onSelect={item => { setOrder(item); focusStep() }}/> : !supplier ?
      <Picker<SupplierOption> label="Buscar proveedor por nombre o RFC" path="/api/suppliers" onExpired={onExpired}
        describe={item => item.tradeName || item.legalName} onSelect={item => { setSupplier(item); focusStep() }}/> :
      loading ? <p role="status">Consultando cantidades pendientes…</p> : unavailable ? <>
        <p role="alert">No se pudieron consultar las partidas del pedido.</p>
        <button onClick={() => setRevision(revision + 1)}>Reintentar</button>
      </> : pending && (pending.length ? <form onSubmit={save}>
        <label className="quote-notes">Referencia del proveedor (opcional)
          <input maxLength={160} value={reference} onChange={event => setReference(event.target.value)} disabled={saving}/>
        </label>
        <p>Captura la cantidad solo en las partidas que vas a comprar.</p>
        <ul className="customer-list">{pending.map(line => <li key={line.id} className="quote-line">
          <div><strong>{line.productName}</strong><p>{line.sku} · {line.pending} pendientes</p></div>
          <label>Cantidad de {line.sku}
            <input type="number" min={1} max={line.pending} value={draft[line.id]?.quantity ?? ''} disabled={saving}
              onChange={event => setLine(line.id, { quantity: event.target.value })}/>
          </label>
          <label>Costo unitario de {line.sku} (MXN)
            <input type="number" min="0.01" max="9999999999.99" step="0.01" inputMode="decimal"
              value={draft[line.id]?.unitCost ?? ''} required={Number(draft[line.id]?.quantity) > 0} disabled={saving}
              onChange={event => setLine(line.id, { unitCost: event.target.value })}/>
          </label>
        </li>)}</ul>
        {!!unavailableIds.length && <div role="alert">
          Algunas partidas elegidas ya quedaron cubiertas por otra compra.
          <button type="button" className="secondary" onClick={() => {
            setDraft(previous => Object.fromEntries(Object.entries(previous).filter(([key]) => !unavailableIds.includes(key))))
          }}>Quitar partidas cubiertas</button>
        </div>}
        <p className="quote-total">Subtotal {money.format(subtotal)}</p>
        <div className="customer-actions catalog-tabs">
          <button disabled={saving || !lines.length || unavailableIds.length > 0}>{saving ? 'Registrando…' : 'Registrar compra'}</button>
          <button type="button" className="secondary" disabled={saving} onClick={() => {
            setError(''); setRevision(revision + 1)
          }}>Actualizar partidas</button>
        </div>
      </form> : <p role="status">Este pedido ya tiene todas sus partidas asignadas a compras.</p>)}
    <button className="secondary" disabled={saving} onClick={() => {
      if (!hasDraft || window.confirm('¿Descartar la compra sin guardar?')) onCancel()
    }}>Volver a compras</button>
  </>
}

export function Purchases({ initialId, onExpired }: { initialId: string | null; onExpired: () => Promise<void> }) {
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState(initialId)
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [rows, setRows] = useState<Page>()
  const [purchase, setPurchase] = useState<Purchase>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const confirmDiscard = useConfirmDiscard()

  useEffect(() => {
    if (creating) return
    const request = new AbortController()
    setLoading(true)
    setError('')
    fetch(selected ? base + '/' + selected : base + '?page=' + page,
      { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (request.signal.aborted) return
      if (selected) setPurchase(data as Purchase)
      else setRows(data as Page)
    }).catch(() => { if (!request.signal.aborted) setError('No se pudo consultar la información de compras.') })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [selected, page, revision, creating, onExpired])

  function navigate(id: string | null, create = false) {
    setCreating(create)
    setSelected(id)
    setPurchase(undefined)
    setNotice('')
    setError('')
    setLoading(true)
    requestAnimationFrame(() => heading.current?.focus())
  }

  return <section className="customer-panel purchases" aria-labelledby="purchases-title">
    <h1 id="purchases-title" ref={heading} tabIndex={-1}>{creating ? 'Nueva compra' :
      selected && purchase ? 'Compra ' + purchase.number : 'Compras a proveedores'}</h1>
    {notice && <p role="status">{notice}</p>}
    {creating ? <PurchaseForm onExpired={onExpired} onCancel={() => navigate(null)} onCreated={id => {
      navigate(id)
      setNotice('Compra registrada.')
    }}/> : <>
      {selected ? <button className="secondary purchase-action" onClick={() => {
        if (confirmDiscard?.() !== false) navigate(null)
      }}>Volver a compras</button> :
        <button className="purchase-action" onClick={() => navigate(null, true)}>Nueva compra</button>}
      {loading ? <p role="status">Cargando {selected ? 'compra' : 'compras'}…</p> : error ? <>
        <p role="alert">{error}</p>
        <button onClick={() => setRevision(revision + 1)}>Reintentar</button>
      </> : selected && purchase ? <>
        <dl className="account-details purchase-summary">
          <div><dt>Proveedor</dt><dd>{purchase.supplierName}</dd></div>
          <div><dt>Pedido de cliente</dt><dd>{purchase.orderNumber}</dd></div>
          {purchase.supplierReference && <div><dt>Referencia</dt><dd>{purchase.supplierReference}</dd></div>}
          <div><dt>Subtotal</dt><dd>{money.format(purchase.subtotal)}</dd></div>
        </dl>
        <h2 className="catalog-form-title">Partidas</h2>
        <ul className="customer-list purchase-lines">{purchase.lines.map(line => <li key={line.id}>
          <div><strong>{line.productName}</strong><p>{line.sku} · {money.format(line.unitCost)} por unidad</p></div>
          <dl className="purchase-quantities">
            <div><dt>Recibidas</dt><dd>{line.received} de {line.quantity}</dd></div>
            <div><dt>Pendientes</dt><dd>{line.quantity - line.received}</dd></div>
          </dl>
        </li>)}</ul>
        <PurchaseReceipts purchaseId={purchase.id} lines={purchase.lines} onExpired={onExpired} onRefresh={message => {
          setNotice(message ?? '')
          setLoading(true)
          setRevision(previous => previous + 1)
          requestAnimationFrame(() => heading.current?.focus())
        }}/>
      </> : rows && <>
        {!rows.items.length ? <p role="status">Aún no hay compras registradas.</p> :
          <ResponsiveTable label="Compras a proveedores" rows={rows.items} rowKey={row => row.id}
            columns={[
              { label: 'Compra y proveedor', render: row => <>Compra {row.number} <span className="record-detail">{row.supplierName}</span></> },
              { label: 'Pedido de cliente', render: row => row.orderNumber },
              { label: 'Subtotal', kind: 'number', render: row => money.format(row.subtotal) },
              { label: 'Acciones', kind: 'actions', render: row =>
                <button className="secondary" aria-label={'Ver compra ' + row.number} onClick={() => navigate(row.id)}>Ver compra</button> },
            ]}/>}
        {(rows.hasNext || page > 1) && <nav className="customer-actions" aria-label="Páginas de compras">
          <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
          <span aria-live="polite">Página {page}</span>
          <button className="secondary" disabled={!rows.hasNext} onClick={() => setPage(page + 1)}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
