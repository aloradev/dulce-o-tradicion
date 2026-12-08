import { useEffect, useState } from 'react'
import { formatMxn as money } from './money'

type DashboardData = {
  from: string
  through: string
  activity: { orders: number; deliveries: number; invoiced: string; collected: string }
  current: { ordersPending: number; receivables: string }
  pendingOrders: { id: string; number: number; customerName: string; createdAt: string }[]
}

const units = new Intl.NumberFormat('es-MX')
const day = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'UTC' })
const orderDate = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: 'America/Cancun' })

export function Dashboard({ onExpired, onOrder, onReceivables }: {
  onExpired: () => Promise<void>
  onOrder: (id: string) => void
  onReceivables: () => void
}) {
  const [days, setDays] = useState(30)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<DashboardData>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setError(false)
    fetch('/api/dashboard?' + new URLSearchParams({ days: String(days) }), { cache: 'no-store', signal: request.signal })
      .then(async response => {
        if (response.status === 401 && !request.signal.aborted) return await onExpired()
        if (!response.ok) throw new Error()
        const result: DashboardData = await response.json()
        if (!request.signal.aborted) setData(result)
      }).catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [days, onExpired, revision])

  return <section className="customer-panel" aria-labelledby="dashboard-title">
    <h1 id="dashboard-title" tabIndex={-1}>Panel operativo</h1>
    <label className="dashboard-period">Periodo de actividad
      <select className="role-select" value={days} onChange={event => setDays(Number(event.target.value))}>
        <option value={7}>Últimos 7 días</option>
        <option value={30}>Últimos 30 días</option>
        <option value={90}>Últimos 90 días</option>
      </select>
    </label>
    {loading ? <p role="status">Consultando el panel operativo.</p> : error ? <>
      <p role="alert">No se pudo consultar el panel operativo.</p>
      <button type="button" className="secondary" onClick={() => setRevision(value => value + 1)}>Reintentar consulta</button>
    </> : data && <>
      <section className="catalog-filters" aria-labelledby="dashboard-activity">
        <h2 className="catalog-form-title" id="dashboard-activity">Actividad del periodo</h2>
        <p>Del <time dateTime={data.from}>{day.format(new Date(data.from))}</time> al{' '}
          <time dateTime={data.through}>{day.format(new Date(data.through))}</time></p>
        <dl className="receivables-summary">
          <div><dt>Pedidos registrados</dt><dd>{units.format(data.activity.orders)}</dd></div>
          <div><dt>Entregas registradas</dt><dd>{units.format(data.activity.deliveries)}</dd></div>
          <div><dt>Facturado</dt><dd>{money(data.activity.invoiced)}</dd></div>
          <div><dt>Cobrado</dt><dd>{money(data.activity.collected)}</dd></div>
        </dl>
      </section>
      <section className="catalog-filters" aria-labelledby="dashboard-current">
        <h2 className="catalog-form-title" id="dashboard-current">Pendientes al día de hoy</h2>
        <dl className="receivables-summary">
          <div><dt>Pedidos por entregar</dt><dd>{units.format(data.current.ordersPending)}</dd></div>
          <div><dt>Saldo total por cobrar</dt><dd>{money(data.current.receivables)}</dd></div>
        </dl>
        <button className="secondary" onClick={onReceivables}>Ver cuentas por cobrar</button>
        {data.pendingOrders.length > 0 ? <>
          <h3 className="catalog-filters">Pedidos pendientes más antiguos</h3>
          <ul className="customer-list">{data.pendingOrders.map(order => <li className="quote-line" key={order.id}>
            <div><strong>Pedido {order.number} · {order.customerName}</strong>
              <p><time dateTime={order.createdAt}>{orderDate.format(new Date(order.createdAt))}</time></p></div>
            <button className="secondary" onClick={() => onOrder(order.id)}
              aria-label={'Ver pedido ' + order.number + ' de ' + order.customerName}>Ver pedido</button>
          </li>)}</ul>
        </> : <p className="catalog-filters">No hay pedidos pendientes de entrega.</p>}
      </section>
    </>}
  </section>
}
