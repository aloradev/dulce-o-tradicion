import { useEffect, useRef, useState, type FormEvent } from 'react'
import { InvoicePayments } from './InvoicePayments'
import { formatMxn as money } from './money'
import { ResponsiveTable } from './ResponsiveTable'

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

export function Receivables({ initialInvoice = '', onExpired, onOrder }: {
  initialInvoice?: string
  onExpired: () => Promise<void>
  onOrder: (id: string) => void
}) {
  const [query, setQuery] = useState<{ search: string; status: Status; page: number }>({
    search: initialInvoice, status: initialInvoice ? 'all' : 'pending', page: 1,
  })
  const [data, setData] = useState<Page>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<Receivable>()
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (initialInvoice) heading.current?.focus()
  }, [initialInvoice])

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
      if (request.signal.aborted) return
      if (query.page > 1 && result.items.length === 0) {
        setQuery({ ...query, page: query.page - 1 })
        return
      }
      setData(result)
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

  function closePayments() {
    const returnTo = selected?.fiscalId
    setSelected(undefined)
    requestAnimationFrame(() => {
      const button = returnTo && document.getElementById('receivable-payments-' + returnTo)
      if (button) button.focus()
      else heading.current?.focus()
    })
  }

  return <section className="customer-panel" aria-labelledby="receivables-title">
    <h1 id="receivables-title" ref={heading} tabIndex={-1}>Cuentas por cobrar</h1>
    {selected && <section aria-labelledby="receivable-invoice-title">
      <h2 className="catalog-form-title" id="receivable-invoice-title">
        Factura {[selected.series, selected.folio].filter(Boolean).join(' ') || selected.fiscalId}
      </h2>
      <p><strong>{selected.customerName}</strong> · Pedido {selected.orderNumber}</p>
      <InvoicePayments key={selected.fiscalId}
        endpoint={'/api/orders/' + selected.salesOrderId + '/invoices/' + selected.fiscalId + '/payments'}
        onRecorded={() => setQuery(previous => ({ ...previous }))}
        onClose={closePayments} onExpired={onExpired} closeLabel="Volver a cuentas por cobrar"/>
    </section>}
    <div hidden={!!selected}>
    <form className="receivables-filters" onSubmit={search}>
      <label>Cliente, pedido, folio o UUID
        <input type="search" name="search" maxLength={160} defaultValue={initialInvoice}/>
      </label>
      <label>Estado de la factura
        <select className="role-select" name="status" defaultValue={initialInvoice ? 'all' : 'pending'}>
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
        <ResponsiveTable label="Facturas por fecha de emisión" rows={data.items} rowKey={invoice => invoice.fiscalId}
          columns={[
            { label: 'Cliente y factura', render: invoice => <>{invoice.customerName}
              <span className="record-detail">Pedido {invoice.orderNumber}
                {invoice.folio && ' · Factura ' + [invoice.series, invoice.folio].filter(Boolean).join(' ')}</span>
              <span className="record-detail">UUID {invoice.fiscalId}</span></> },
            { label: 'Emisión', render: invoice => <><time dateTime={invoice.issuedOn}>{invoice.issuedOn.split('-').reverse().join('/')}</time>
              <span className="record-detail">{invoice.daysSinceIssue < 0 ? 'Fecha de emisión futura' : invoice.daysSinceIssue === 0
                ? 'Emitida hoy' : invoice.daysSinceIssue === 1 ? '1 día desde emisión' : units.format(invoice.daysSinceIssue) + ' días desde emisión'}</span></> },
            { label: 'Saldo pendiente', kind: 'number', render: invoice => <strong>{money(invoice.balance)}</strong> },
            { label: 'Cobrado', kind: 'number', render: invoice => <>{money(invoice.paid)}
              <span className="record-detail">de {money(invoice.total)}</span></> },
            { label: 'Acciones', kind: 'actions', render: invoice => <>
              <button type="button" id={'receivable-payments-' + invoice.fiscalId} onClick={() => setSelected(invoice)}
                aria-label={'Ver cobros de ' + invoice.customerName + ', factura ' + (invoice.folio ?? invoice.fiscalId)}>Ver cobros</button>
              <button type="button" className="secondary" onClick={() => onOrder(invoice.salesOrderId)}
                aria-label={'Ver pedido ' + invoice.orderNumber + ' de ' + invoice.customerName}>Ver pedido</button>
            </> },
          ]}/>}
      {(query.page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de cuentas por cobrar">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!data.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
    </div>
  </section>
}
