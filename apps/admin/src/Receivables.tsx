import { useEffect, useState, type FormEvent } from 'react'

type Status = 'pending' | 'settled' | 'all'
type Amounts = { total: string; paid: string; balance: string }
type Receivable = Amounts & {
  fiscalId: string
  salesOrderId: string
  orderNumber: number
  customerName: string
  series: string | null
  folio: string | null
  issuedOn: string
  daysSinceIssue: number
}
type Page = { items: Receivable[]; summary: Amounts & { count: number }; hasNext: boolean }
const units = new Intl.NumberFormat('es-MX')

function money(amount: string) {
  const [whole, fraction] = amount.split('.')
  return '$ ' + units.format(BigInt(whole)) + '.' + fraction + ' MXN'
}

export function Receivables({ onExpired, onOrder }: {
  onExpired: () => Promise<void>
  onOrder: (id: string) => void
}) {
  const [query, setQuery] = useState<{ search: string; status: Status; page: number }>({ search: '', status: 'pending', page: 1 })
  const [data, setData] = useState<Page>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    const parameters = new URLSearchParams({ search: query.search, status: query.status, page: String(query.page) })
    setLoading(true)
    setError('')
    fetch('/api/receivables?' + parameters, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (response.status === 403) throw new Error('Tu cuenta no tiene acceso a cuentas por cobrar.')
      if (!response.ok) throw new Error('No se pudieron consultar las cuentas por cobrar.')
      const result: Page = await response.json()
      if (!request.signal.aborted) setData(result)
    }).catch((cause: unknown) => {
      if (!request.signal.aborted) setError(cause instanceof TypeError ? 'Revisa tu conexión e intenta de nuevo.' :
        cause instanceof Error ? cause.message : 'No se pudieron consultar las cuentas por cobrar.')
    }).finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [onExpired, query])

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setQuery({ search: String(form.get('search')).trim(), status: form.get('status') as Status, page: 1 })
  }

  return <section className="customer-panel" aria-labelledby="receivables-title">
    <h1 id="receivables-title" tabIndex={-1}>Cuentas por cobrar</h1>
    <form className="receivables-filters" onSubmit={search}>
      <label>Cliente, pedido, folio o UUID
        <input type="search" name="search" maxLength={160}/>
      </label>
      <label>Estado de la factura
        <select className="role-select" name="status" defaultValue="pending">
          <option value="pending">Con saldo pendiente</option>
          <option value="settled">Sin saldo pendiente</option>
          <option value="all">Todas</option>
        </select>
      </label>
      <button>Buscar</button>
    </form>
    {loading ? <p role="status">Consultando cuentas por cobrar.</p> : error ? <>
      <p role="alert">{error}</p>
      <button type="button" className="secondary" onClick={() => setQuery({ ...query })}>Reintentar consulta</button>
    </> : data && <>
      <dl className="receivables-summary" aria-label="Totales de la consulta">
        <div><dt>Saldo pendiente</dt><dd>{money(data.summary.balance)}</dd></div>
        <div><dt>Cobrado</dt><dd>{money(data.summary.paid)}</dd></div>
        <div><dt>Facturado</dt><dd>{money(data.summary.total)}</dd></div>
        <div><dt>Facturas encontradas</dt><dd>{units.format(data.summary.count)}</dd></div>
      </dl>
      {data.items.length === 0 ? <p role="status">No hay facturas para esta consulta.</p> :
        <ul className="customer-list receivables-list" aria-label="Facturas por fecha de emisión">
          {data.items.map(invoice => <li key={invoice.fiscalId}>
            <div>
              <strong>{invoice.customerName}</strong>
              <p>Pedido {invoice.orderNumber}{invoice.folio && ' · Factura ' + [invoice.series, invoice.folio].filter(Boolean).join(' ')}</p>
              <p><time dateTime={invoice.issuedOn}>{invoice.issuedOn.split('-').reverse().join('/')}</time>
                {' · '}{invoice.daysSinceIssue < 0 ? 'Fecha de emisión futura' : invoice.daysSinceIssue === 0
                  ? 'Emitida hoy' : invoice.daysSinceIssue === 1 ? '1 día desde emisión' : units.format(invoice.daysSinceIssue) + ' días desde emisión'}</p>
              <p>UUID {invoice.fiscalId}</p>
            </div>
            <div className="receivable-balance">
              <strong>Saldo {money(invoice.balance)}</strong>
              <p>Cobrado {money(invoice.paid)} de {money(invoice.total)}</p>
            </div>
            <button type="button" className="secondary" onClick={() => onOrder(invoice.salesOrderId)}
              aria-label={'Abrir pedido ' + invoice.orderNumber + ' de ' + invoice.customerName}>Ver pedido</button>
          </li>)}
        </ul>}
      {(query.page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de cuentas por cobrar">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!data.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
