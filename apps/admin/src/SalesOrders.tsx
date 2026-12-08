import { useEffect, useRef, useState, type FormEvent } from 'react'
import { DirectOrderForm } from './DirectOrderForm'
import { OrderReservations } from './OrderReservations'
import { OrderDeliveries } from './OrderDeliveries'
import { DeliveryIncidents } from './DeliveryIncidents'
import { OrderInvoices } from './OrderInvoices'
import { OrderFinancialSummary } from './OrderFinancialSummary'

type OrderRow = {
  id: string
  number: number
  customerName: string
  customerReference: string | null
  createdAt: string
  subtotal?: number
}
type Order = OrderRow & {
  quoteNumber?: number | null
  lines?: { productId: string; sku: string; productName: string; quantity: number; unitPrice: number }[]
}
type OrderPage = { items: OrderRow[]; hasNext: boolean }
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' })
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Cancun' })

export function SalesOrders({ initialId, onExpired, deliveryOnly = false }: {
  initialId: string | null
  onExpired: () => Promise<void>
  deliveryOnly?: boolean
}) {
  const endpoint = deliveryOnly ? '/api/delivery-orders' : '/api/orders'
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [selectedId, setSelectedId] = useState(initialId)
  const [creating, setCreating] = useState(false)
  const [notice, setNotice] = useState('')
  const [rows, setRows] = useState<OrderPage>()
  const [order, setOrder] = useState<Order>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [stockRevision, setStockRevision] = useState(0)
  const [financialRevision, setFinancialRevision] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const request = new AbortController()
    const params = new URLSearchParams({ search: query.search, page: String(query.page) })
    const url = selectedId ? endpoint + '/' + selectedId : endpoint + '?' + params
    setLoading(true)
    setError('')
    fetch(url, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error(selectedId ? 'No se pudo abrir el pedido.' : 'No se pudieron consultar los pedidos.')
      const data = await response.json()
      if (request.signal.aborted) return
      if (selectedId) setOrder(data as Order)
      else setRows(data as OrderPage)
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof Error && !(cause instanceof TypeError) ?
        cause.message : 'Revisa tu conexión e intenta de nuevo.')
    }).finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [endpoint, query, selectedId, onExpired])

  function refreshStock() {
    setStockRevision(previous => previous + 1)
  }

  function select(id: string | null) {
    setNotice('')
    setSelectedId(id)
    setOrder(undefined)
    setError('')
    setLoading(true)
    requestAnimationFrame(() => heading.current?.focus())
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setQuery({ search: String(new FormData(event.currentTarget).get('search')).trim(), page: 1 })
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
    {selectedId ? <button className="secondary" onClick={() => select(null)}>Volver a pedidos</button> :
      <div className="customer-actions catalog-tabs">
        <form className="customer-actions" onSubmit={search}>
          <label className="price-search">Buscar por folio, cliente o referencia
            <input type="search" name="search" defaultValue={query.search} maxLength={160}/>
          </label>
          <button>Buscar</button>
        </form>
        {!deliveryOnly && <button onClick={() => {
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
      {!deliveryOnly && order.lines && order.subtotal !== undefined && <>
        <h2 className="catalog-form-title">Partidas</h2>
        <ul className="customer-list">{order.lines.map(line => <li className="quote-line" key={line.productId}>
          <div><strong>{line.productName}</strong><p>{line.sku} · {money.format(line.unitPrice)} por unidad</p></div>
          <span>Cantidad {line.quantity}</span>
          <strong>{money.format(line.quantity * line.unitPrice)}</strong>
        </li>)}</ul>
        <p className="quote-total">Subtotal {money.format(order.subtotal)}</p>
        <OrderReservations key={order.id} orderId={order.id} onExpired={onExpired}
          stockRevision={stockRevision} onStockChange={refreshStock}/>
      </>}
      <OrderDeliveries key={order.id} orderId={order.id} onExpired={onExpired}
        stockRevision={stockRevision} onStockChange={refreshStock}/>
      <DeliveryIncidents key={'incidents-' + order.id} orderId={order.id} onExpired={onExpired}/>
      {!deliveryOnly && <>
        <OrderFinancialSummary key={order.id} orderId={order.id} revision={financialRevision} onExpired={onExpired}/>
        <OrderInvoices key={'invoices-' + order.id} orderId={order.id} onExpired={onExpired}
          onFinancialChange={() => setFinancialRevision(value => value + 1)}/>
      </>}
    </> : rows && <>
      {rows.items.length === 0 ? <p role="status">{query.search ? 'No se encontraron pedidos.' :
        'Aún no hay pedidos.'}</p> :
        <ul className="customer-list">{rows.items.map(row => <li key={row.id}>
          <div><strong>{row.number} · {row.customerName}</strong>
            <p>{date.format(new Date(row.createdAt))}{row.subtotal !== undefined && ' · ' + money.format(row.subtotal)}
              {row.customerReference && ' · ' + row.customerReference}</p>
          </div>
          <button className="secondary" aria-label={'Abrir pedido ' + row.number} onClick={() => select(row.id)}>Abrir</button>
        </li>)}</ul>}
      {(rows.hasNext || query.page > 1) && <nav className="customer-actions" aria-label="Páginas de pedidos">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!rows.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
    </>}
  </section>
}
