import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'
import { ResponsiveTable } from './ResponsiveTable'

type Stock = { id: string; sku: string; name: string; active: boolean; quantity: number; reserved: number; available: number; shortfall: number }
type Entry = {
  id: string; quantity: number; receivedAt: string; receiptNumber: number
  purchaseId: string; reference: string | null
}
type Exit = { deliveryId: string; salesOrderLineId: string; quantity: number; deliveredAt: string; deliveryNumber: number; orderNumber: number }
type Page<T> = { items: T[]; hasNext: boolean }
type Count = { id: string; countedAt: string; previousQuantity: number; countedQuantity: number; reason: string }
type ProductPage = (Page<Entry> | Page<Count> | Page<Exit>) & { product: Stock }
type EntryPage = Page<Entry> & { product: Stock }
type CountPage = Page<Count> & { product: Stock }
type ExitPage = Page<Exit> & { product: Stock }
const movementLabels = { entries: 'Entradas', exits: 'Salidas', counts: 'Conteos y ajustes' }
type Detail = { id: string; page: number; view: keyof typeof movementLabels }
const path = '/api/inventory'
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Cancun' })
const units = new Intl.NumberFormat('es-MX')

function StockBalance({ stock }: { stock: Stock }) {
  return <dl className="stock-balance" aria-label="Saldos en unidades">
    <div className="stock-available"><dt>Disponibles</dt><dd>{units.format(stock.available)} u.</dd></div>
    <div><dt>Existencias</dt><dd>{units.format(stock.quantity)} u.</dd></div>
    <div><dt>Reservadas</dt><dd>{units.format(stock.reserved)} u.</dd></div>
    {stock.shortfall > 0 && <div className="stock-shortfall">
      <dt>Faltante</dt><dd>{units.format(stock.shortfall)} u.</dd>
    </div>}
  </dl>
}

export function Inventory({ onExpired, onPurchase, canCount }: {
  onExpired: () => Promise<void>
  onPurchase: (id: string) => void
  canCount: boolean
}) {
  const [query, setQuery] = useState({ page: 1, search: '' })
  const [detail, setDetail] = useState<Detail>()
  const [stock, setStock] = useState<Page<Stock>>()
  const [entries, setEntries] = useState<EntryPage>()
  const [exits, setExits] = useState<ExitPage>()
  const [counts, setCounts] = useState<CountPage>()
  const [request, setRequest] = useState<{ id: string; expectedQuantity: number }>()
  const [editedRequest, setEditedRequest] = useState<string>()
  useDraftGuard(!!request && request.id === editedRequest)
  const [saving, setSaving] = useState(false)
  const [countError, setCountError] = useState('')
  const [notice, setNotice] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const url = detail ? path + '/' + detail.id + '/' + detail.view + '?page=' + detail.page :
    path + '?' + new URLSearchParams({ page: String(query.page), search: query.search })

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setError(false)
    fetch(url, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (request.signal.aborted) return
      if (detail?.view === 'counts') setCounts(data as CountPage)
      else if (detail?.view === 'exits') setExits(data as ExitPage)
      else if (detail) setEntries(data as EntryPage)
      else setStock(data as Page<Stock>)
    }).catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [url, detail, revision, onExpired])

  function open(id?: string) {
    if (request && !window.confirm('¿Descartar el conteo sin guardar?')) return
    setDetail(id ? { id, page: 1, view: 'entries' } : undefined)
    setEntries(undefined)
    setExits(undefined)
    setCounts(undefined)
    setRequest(undefined)
    setCountError('')
    setNotice('')
    setLoading(true)
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function saveCount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!request || !detail || saving) return
    const fields = new FormData(event.currentTarget)
    setSaving(true)
    setCountError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(path + '/' + detail.id + '/counts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ ...request, countedQuantity: Number(fields.get('quantity')), reason: fields.get('reason') }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const data: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (data.errors) throw new Error(Object.values(data.errors).flat().join(' '))
        if (data.message) throw new Error(data.message)
      }
      if (!response.ok) throw new Error('No se pudo registrar el conteo.')
      setRequest(undefined)
      setNotice('Conteo registrado.')
      setLoading(true)
      setDetail({ ...detail, page: 1 })
      requestAnimationFrame(() => heading.current?.focus())
    } catch (cause) {
      setCountError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get('search')).trim()
    setQuery({ page: 1, search: term })
    setRevision(previous => previous + 1)
  }

  const page = detail?.page ?? query.page
  const history: ProductPage | undefined = detail?.view === 'counts' ? counts : detail?.view === 'exits' ? exits : entries
  const result = detail ? history : stock
  function changePage(next: number) {
    if (detail) setDetail({ ...detail, page: next })
    else setQuery({ ...query, page: next })
  }

  return <section className="customer-panel" aria-labelledby="inventory-title">
    <h1 id="inventory-title" ref={heading} tabIndex={-1}>{detail ? 'Historial de inventario' : 'Inventario'}</h1>
    {notice && <p role="status">{notice}</p>}
    {detail ? <>
      <button className="secondary" disabled={saving} onClick={() => open()}>Volver a inventario</button>
      <nav className="customer-actions catalog-filters" aria-label="Tipos de movimientos">
        {(['entries', 'exits', 'counts'] as const).map(view => <button key={view} type="button"
          className={detail.view === view ? '' : 'secondary'} aria-pressed={detail.view === view}
          disabled={saving} onClick={() => {
            if (detail.view === view || (request && !window.confirm('¿Descartar el conteo sin guardar?'))) return
            setRequest(undefined); setCountError(''); setNotice('')
            setDetail({ ...detail, view, page: 1 })
          }}>{movementLabels[view]}</button>)}
      </nav>
    </> : <>
      <p>El saldo incorpora recepciones, entregas y ajustes por conteo físico.</p>
      <form className="stock-search catalog-filters" onSubmit={search}>
        <label>Buscar producto por nombre o SKU
          <input type="search" name="search" defaultValue={query.search} maxLength={200}/>
        </label>
        <button>Buscar</button>
      </form>
    </>}
    {loading ? <p role="status">Consultando {detail ? 'movimientos' : 'existencias'}…</p> : error ? <>
      <p role="alert">No se pudo consultar el inventario.</p>
      <button onClick={() => setRevision(previous => previous + 1)}>Reintentar</button>
    </> : <>
      {detail && history && <>
        <h2 className="catalog-form-title catalog-filters">{history.product.sku} · {history.product.name}</h2>
        <StockBalance stock={history.product}/>
      </>}
      {detail?.view === 'counts' && counts ? <>
        {canCount && (request ? <form className="customer-form catalog-filters" onSubmit={saveCount}
          onChange={() => setEditedRequest(request.id)}>
          <h3>Registrar conteo físico</h3>
          <label>Unidades contadas<input autoFocus name="quantity" type="number" min={0} max={Number.MAX_SAFE_INTEGER} step={1}
            required disabled={saving}/></label>
          <label>Motivo<input name="reason" maxLength={300} required disabled={saving}/></label>
          {countError && <p role="alert">{countError}</p>}
          <div className="customer-actions">
            <button disabled={saving}>{saving ? 'Registrando…' : 'Guardar conteo'}</button>
            <button type="button" className="secondary" disabled={saving} onClick={() => {
              setRequest(undefined); setCountError('')
              requestAnimationFrame(() => heading.current?.focus())
            }}>Cancelar</button>
            <button type="button" className="secondary" disabled={saving} onClick={() => {
              if (window.confirm('¿Descartar esta captura y consultar el saldo vigente?')) {
                setRequest(undefined); setCountError(''); setRevision(previous => previous + 1)
              }
            }}>Actualizar saldo</button>
          </div>
        </form> : <button className="catalog-tabs" onClick={() => {
          setNotice('')
          setRequest({ id: crypto.randomUUID(), expectedQuantity: counts.product.quantity })
        }}>Registrar conteo</button>)}
        {!counts.items.length ? <p role="status">Aún no hay conteos registrados.</p> :
          <ul className="customer-list">{counts.items.map(item => {
            const difference = item.countedQuantity - item.previousQuantity
            return <li className="quote-line" key={item.id}><div>
              <strong>{difference > 0 ? '+' : ''}{units.format(difference)} u. · {item.reason}</strong>
              <p>{date.format(new Date(item.countedAt))} · De {units.format(item.previousQuantity)} a {units.format(item.countedQuantity)} u.</p>
            </div></li>
          })}</ul>}
      </> : detail?.view === 'entries' && entries ? <>
        {!entries.items.length ? <p role="status">Este producto aún no tiene entradas registradas.</p> :
          <ul className="customer-list">{entries.items.map(entry => <li className="quote-line" key={entry.id}>
            <div><strong>Recepción {entry.receiptNumber} · +{units.format(entry.quantity)} u.</strong>
              <p>{date.format(new Date(entry.receivedAt))}{entry.reference && ' · ' + entry.reference}</p>
            </div>
            <button className="secondary" aria-label={'Ver compra de la recepción ' + entry.receiptNumber}
              onClick={() => onPurchase(entry.purchaseId)}>Ver compra</button>
          </li>)}</ul>}
      </> : detail?.view === 'exits' && exits ? <>
        {!exits.items.length ? <p role="status">Este producto aún no tiene salidas registradas.</p> :
          <ul className="customer-list">{exits.items.map(exit => <li key={exit.deliveryId + ':' + exit.salesOrderLineId}>
            <div><strong>Entrega {exit.deliveryNumber} · −{units.format(exit.quantity)} u.</strong>
              <p>Pedido {exit.orderNumber} · {date.format(new Date(exit.deliveredAt))}</p>
            </div>
          </li>)}</ul>}
      </> : !detail && stock && <>
        {!stock.items.length ? <p role="status">No se encontraron productos.</p> :
          <ResponsiveTable label="Existencias en unidades" rows={stock.items} rowKey={product => product.id}
            columns={[
              { label: 'Producto y SKU', render: product => <>{product.name}
                <span className="record-detail">{product.sku}{!product.active && ' · Inactivo'}</span></> },
              { label: 'Existencias', kind: 'number', render: product => units.format(product.quantity) },
              { label: 'Reservadas', kind: 'number', render: product => units.format(product.reserved) },
              { label: 'Disponibles', kind: 'number', render: product => <strong>{units.format(product.available)}</strong> },
              { label: 'Faltante', kind: 'number', render: product => product.shortfall > 0 ?
                <strong className="record-shortfall">{units.format(product.shortfall)}</strong> : '0' },
              { label: 'Acciones', kind: 'actions', render: product =>
                <button className="secondary" aria-label={'Ver movimientos de ' + product.name}
                  onClick={() => open(product.id)}>Ver movimientos</button> },
            ]}/>}
      </>}
      {!request && result && (result.hasNext || page > 1) && <nav className="customer-actions" aria-label="Páginas de inventario">
        <button className="secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>Anterior</button>
        <span aria-live="polite">Página {page}</span>
        <button className="secondary" disabled={!result.hasNext} onClick={() => changePage(page + 1)}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
