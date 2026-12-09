import { useEffect, useRef, useState, type FormEvent } from 'react'
import { DirectOrderForm } from './DirectOrderForm'
import { OrderReservations } from './OrderReservations'
import { OrderDeliveries, type DeliveryProgress } from './OrderDeliveries'
import { DeliveryIncidents } from './DeliveryIncidents'
import { OrderInvoices } from './OrderInvoices'
import { OrderFinancialSummary } from './OrderFinancialSummary'
import { formatMxn } from './money'
import { useConfirmDiscard } from './draftGuard'
import { ResponsiveTable } from './ResponsiveTable'
import { describeServerFailure } from './apiFailure'

type OrderRow = {
  id: string
  number: number
  customerName: string
  customerReference: string | null
  createdAt: string
  subtotal?: number
  pending?: number
}
type Order = OrderRow & {
  quoteNumber?: number | null
  lines?: { productId: string; sku: string; productName: string; quantity: number; unitPrice: number }[]
}
type OrderPage = { items: OrderRow[]; hasNext: boolean }
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' })
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Cancun' })
const units = new Intl.NumberFormat('es-MX')
type DeliveryStatus = 'pending' | 'complete' | 'all'

export function SalesOrders({ initialId, onExpired, onReceivable, deliveryOnly = false }: {
  initialId: string | null
  onExpired: () => Promise<void>
  onReceivable?: (fiscalId: string) => void
  deliveryOnly?: boolean
}) {
  const endpoint = deliveryOnly ? '/api/delivery-orders' : '/api/orders'
  const [query, setQuery] = useState<{ search: string; page: number; status: DeliveryStatus }>({
    search: '', page: 1, status: deliveryOnly ? 'pending' : 'all',
  })
  const [selectedId, setSelectedId] = useState(initialId)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState('')
  const [rows, setRows] = useState<OrderPage>()
  const [order, setOrder] = useState<Order>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stockRevision, setStockRevision] = useState(0)
  const [financialRevision, setFinancialRevision] = useState(0)
  const [progress, setProgress] = useState<DeliveryProgress>()
  const [balance, setBalance] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)
  const deliveryAction = useRef<{ start: () => void }>(null)
  const incidentAction = useRef<{ start: () => void }>(null)
  const reservationsSection = useRef<HTMLDivElement>(null)
  const deliveriesSection = useRef<HTMLDivElement>(null)
  const invoicesSection = useRef<HTMLDivElement>(null)
  const confirmDiscard = useConfirmDiscard()

  useEffect(() => {
    const request = new AbortController()
    const params = new URLSearchParams({ search: query.search, page: String(query.page) })
    if (deliveryOnly) params.set('status', query.status)
    const url = selectedId ? endpoint + '/' + selectedId : endpoint + '?' + params
    setLoading(true)
    setError('')
    fetch(url, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) {
        const message = selectedId ? 'No se pudo abrir el pedido.' : 'No se pudieron consultar los pedidos.'
        throw new Error(response.status >= 500 ? await describeServerFailure(response, message) : message)
      }
      const data = await response.json()
      if (request.signal.aborted) return
      if (selectedId) setOrder(data as Order)
      else setRows(data as OrderPage)
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof Error && !(cause instanceof TypeError) ?
        cause.message : 'Revisa tu conexión e intenta de nuevo.')
    }).finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [deliveryOnly, endpoint, query, selectedId, onExpired])

  function refreshStock() {
    setProgress(undefined)
    setStockRevision(previous => previous + 1)
  }

  function select(id: string | null) {
    setNotice('')
    setSelectedId(id)
    setOrder(undefined)
    setProgress(undefined)
    setBalance(undefined)
    setError('')
    setLoading(true)
    requestAnimationFrame(() => heading.current?.focus())
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const status = form.get('status')
    setQuery({ search: String(form.get('search')).trim(), page: 1,
      status: status === 'pending' || status === 'complete' ? status : 'all' })
  }

  return <section className="customer-panel" aria-labelledby="orders-title">
    <h1 id="orders-title" ref={heading} tabIndex={-1}>{creating ? 'Nuevo pedido' :
      selectedId && order ? 'Pedido ' + order.number : deliveryOnly ? 'Entregas' : 'Pedidos de clientes'}</h1>
    {notice && <p role="status">{notice}</p>}
    {creating ? <DirectOrderForm onExpired={onExpired} onCancel={() => {
      setCreating(false)
      requestAnimationFrame(() => heading.current?.focus())
    }} onCreated={id => {
      setCreating(false)
      select(id)
      setNotice('Pedido registrado.')
    }}/> : <>
    {selectedId ? <button className="secondary mobile-full" onClick={() => {
      if (confirmDiscard?.() !== false) select(null)
    }}>{deliveryOnly ? 'Volver a entregas' : 'Volver a pedidos'}</button> :
      <div className="customer-actions catalog-tabs">
        <form className={deliveryOnly ? 'order-queue-filters' : 'customer-actions picker-search'} onSubmit={search}>
          <label className="price-search">Buscar por folio, cliente o referencia
            <input type="search" name="search" defaultValue={query.search} maxLength={160}/>
          </label>
          {deliveryOnly && <label>Estado de entrega
            <select className="role-select" name="status" defaultValue={query.status}>
              <option value="pending">Pendientes</option>
              <option value="complete">Entregados</option>
              <option value="all">Todos</option>
            </select>
          </label>}
          <button>{deliveryOnly ? 'Aplicar filtros' : 'Buscar'}</button>
        </form>
        {!deliveryOnly && <button className="mobile-full" onClick={() => {
          setCreating(true)
          requestAnimationFrame(() => heading.current?.focus())
        }}>Nuevo pedido</button>}
      </div>}
    {loading ? <p role="status">Cargando {selectedId ? 'pedido' : 'pedidos'}…</p> : error ? <>
      <p role="alert">{error}</p>
      <button onClick={() => setQuery({ ...query })}>Reintentar</button>
    </> : selectedId && order ? <>
      <dl className="account-details">
        <div><dt>Cliente</dt><dd>{order.customerName}</dd></div>
        <div><dt>Fecha</dt><dd>{date.format(new Date(order.createdAt))}</dd></div>
        {order.quoteNumber != null && <div><dt>Cotización</dt><dd>{order.quoteNumber}</dd></div>}
        {order.customerReference && <div><dt>Referencia del cliente</dt><dd>{order.customerReference}</dd></div>}
      </dl>
      <section className="order-overview" aria-labelledby="order-overview-title">
        <h2 className="catalog-form-title" id="order-overview-title">Seguimiento del pedido</h2>
        <dl className="order-overview-metrics" aria-live="polite">
          <div><dt>Pendientes de entrega</dt><dd>{progress ? units.format(progress.pending) + ' u.' : '—'}</dd></div>
          <div><dt>Entregadas</dt><dd>{progress ? units.format(progress.delivered) + ' de ' + units.format(progress.ordered) + ' u.' : '—'}</dd></div>
          {deliveryOnly ? <div><dt>Listas para entregar</dt><dd>{progress ? units.format(progress.deliverable) + ' u.' : '—'}</dd></div> :
            <div><dt>Saldo de facturas vinculadas</dt><dd>{balance === undefined ? '—' : formatMxn(balance)}</dd></div>}
        </dl>
        {progress && progress.ordered > 0 && <progress className="order-progress" aria-label="Avance de entrega"
          value={progress.delivered} max={progress.ordered}/>}
        {deliveryOnly ? <div className="customer-actions order-quick-actions">
          <button type="button" disabled={!progress?.deliverable} onClick={() => deliveryAction.current?.start()}>Registrar entrega</button>
          <button type="button" className="secondary" onClick={() => incidentAction.current?.start()}>Registrar incidencia</button>
        </div> : <nav className="customer-actions order-quick-actions" aria-label="Secciones del pedido">
          <button type="button" className="secondary" onClick={() => reservationsSection.current?.focus()}>Inventario y reservas</button>
          <button type="button" className="secondary" onClick={() => deliveriesSection.current?.focus()}>Entregas</button>
          <button type="button" className="secondary" onClick={() => {
            invoicesSection.current?.querySelector<HTMLElement>('#order-invoices-title')?.focus()
          }}>Facturas y cobros</button>
        </nav>}
      </section>
      {!deliveryOnly && order.lines && order.subtotal !== undefined && <>
        <h2 className="catalog-form-title">Partidas</h2>
        <ul className="customer-list">{order.lines.map(line => <li className="quote-line" key={line.productId}>
          <div><strong>{line.productName}</strong><p>{line.sku} · {money.format(line.unitPrice)} por unidad</p></div>
          <span>Cantidad {line.quantity}</span>
          <strong>{money.format(line.quantity * line.unitPrice)}</strong>
        </li>)}</ul>
        <p className="quote-total">Subtotal {money.format(order.subtotal)}</p>
        <div ref={reservationsSection} tabIndex={-1} role="region" aria-label="Inventario y reservas">
          <OrderReservations key={order.id} orderId={order.id} onExpired={onExpired}
            stockRevision={stockRevision} onStockChange={refreshStock}/>
        </div>
      </>}
      <div ref={deliveriesSection} tabIndex={-1} role="region" aria-label="Entregas e incidencias">
        <OrderDeliveries key={order.id} ref={deliveryAction} orderId={order.id} onExpired={onExpired}
          stockRevision={stockRevision} onStockChange={refreshStock} onProgress={setProgress}/>
        <DeliveryIncidents key={'incidents-' + order.id} ref={incidentAction} orderId={order.id} onExpired={onExpired}/>
      </div>
      {!deliveryOnly && <div ref={invoicesSection} tabIndex={-1} role="region" aria-label="Facturación">
        <OrderFinancialSummary key={order.id} orderId={order.id} revision={financialRevision} onExpired={onExpired}
          onBalance={setBalance}/>
        <OrderInvoices key={'invoices-' + order.id} orderId={order.id} onExpired={onExpired} onReceivable={onReceivable}
          onFinancialChange={() => { setBalance(undefined); setFinancialRevision(value => value + 1) }}/>
      </div>}
    </> : rows && <>
      {rows.items.length === 0 ? <p role="status">{deliveryOnly ? 'No hay pedidos con estos filtros.' : query.search ? 'No se encontraron pedidos.' :
        'Aún no hay pedidos.'}</p> :
        <ResponsiveTable label={deliveryOnly ? 'Pedidos para entrega' : 'Pedidos de clientes'} rows={rows.items} rowKey={row => row.id}
          columns={[
            { label: 'Pedido y cliente', render: row => <>Pedido {row.number} <span className="record-detail">{row.customerName}</span></> },
            { label: 'Fecha y referencia', render: row => <><time dateTime={row.createdAt}>{date.format(new Date(row.createdAt))}</time>
              {row.customerReference && <span className="record-detail">{row.customerReference}</span>}</> },
            deliveryOnly ?
              { label: 'Entrega', render: row => row.pending === undefined ? '—' : row.pending === 0 ? 'Entregado' :
                units.format(row.pending) + (row.pending === 1 ? ' unidad pendiente' : ' unidades pendientes') } :
              { label: 'Subtotal', kind: 'number', render: row => row.subtotal === undefined ? '—' : money.format(row.subtotal) },
            { label: 'Acciones', kind: 'actions', render: row =>
              <button className="secondary" aria-label={'Ver pedido ' + row.number} onClick={() => select(row.id)}>Ver pedido</button> },
          ]}/>}
      {(rows.hasNext || query.page > 1) && <nav className="customer-actions" aria-label="Páginas de pedidos">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!rows.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
    </>}
  </section>
}
