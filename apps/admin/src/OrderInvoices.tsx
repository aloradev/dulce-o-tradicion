import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { InvoicePayments } from './InvoicePayments'

type Invoice = {
  fiscalId: string; issuedAt: string; series: string | null; folio: string | null
  total: string; subtotal: string; paid: string; balance: string
}
type Page = { items: Invoice[]; hasNext: boolean }
const maxXmlBytes = 1_048_576

export function OrderInvoices({ orderId, onExpired, onFinancialChange }: {
  orderId: string
  onExpired: () => Promise<void>
  onFinancialChange: () => void
}) {
  const endpoint = '/api/orders/' + orderId + '/invoices'
  const [query, setQuery] = useState({ page: 1 })
  const [data, setData] = useState<Page>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [selectedId, setSelectedId] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + query.page, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const result: Page = await response.json()
      if (!request.signal.aborted) setData(result)
    }).catch(() => { if (!request.signal.aborted) setLoadError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [endpoint, onExpired, query])

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    setNotice('')
    setError('')
    const file = fileInput.current?.files?.[0]
    if (!file || file.size === 0 || file.size > maxXmlBytes) {
      setError('Selecciona un XML de hasta 1 MB.')
      return
    }
    setSaving(true)
    try {
      const token = await readCsrfToken()
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/xml', 'X-CSRF-TOKEN': token }, body: file,
      })
      if (response.status === 401) return await onExpired()
      if (response.status === 413) throw new Error('El archivo supera el límite de 1 MB.')
      if (!response.ok) {
        const result: { message?: string; errors?: Record<string, string[]> } =
          response.headers.get('Content-Type')?.includes('json') ? await response.json() : {}
        throw new Error(result.message ?? (result.errors ? Object.values(result.errors).flat().join(' ') :
          'No se pudo importar la factura.'))
      }
      if (fileInput.current) fileInput.current.value = ''
      setNotice(response.status === 201 ? 'Factura vinculada al pedido.' : 'Esta factura ya estaba vinculada al pedido.')
      setQuery({ page: 1 })
      onFinancialChange()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar la importación. Puedes reintentar con el mismo archivo.')
    } finally { setSaving(false) }
  }

  const selected = data?.items.find(invoice => invoice.fiscalId === selectedId)

  return <section className="catalog-filters order-deliveries" aria-labelledby="order-invoices-title">
    <h2 className="catalog-form-title" id="order-invoices-title" ref={heading} tabIndex={-1}>Facturas del pedido</h2>
    {!selected && <>
    <p id="invoice-file-help">Adjunta el XML de un CFDI 4.0 de ingreso en MXN emitido en CONTPAQi. Máximo 1 MB.</p>
    <form className="customer-form catalog-filters" onSubmit={upload}>
      <label>Archivo XML
        <input type="file" accept=".xml,application/xml,text/xml" ref={fileInput} required disabled={saving}
          aria-describedby="invoice-file-help" onChange={() => { setError(''); setNotice('') }}/>
      </label>
      <button disabled={saving}>{saving ? 'Importando…' : 'Importar factura'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    </>}
    {selected ? <>
      <p>Factura {[selected.series, selected.folio].filter(Boolean).join(' ') || selected.fiscalId}</p>
      {loadError && <p role="alert">No se pudo actualizar el saldo de la factura.</p>}
      <InvoicePayments key={selected.fiscalId} endpoint={endpoint + '/' + selected.fiscalId + '/payments'}
      balance={selected.balance} onRecorded={() => {
        setQuery({ ...query })
        onFinancialChange()
      }} onExpired={onExpired}
      onClose={() => { setSelectedId(undefined); requestAnimationFrame(() => heading.current?.focus()) }}/>
      </>
      : loading ? <p role="status">Consultando facturas.</p> : loadError ? <>
      <p role="alert">No se pudieron consultar las facturas.</p>
      <button className="secondary" onClick={() => setQuery({ ...query })}>Reintentar consulta</button>
    </> : data && <>
      {data.items.length === 0 ? <p>Aún no hay facturas vinculadas.</p> :
        <ul className="customer-list">{data.items.map(invoice => <li className="quote-line" key={invoice.fiscalId}>
          <div>
            <strong>{[invoice.series, invoice.folio].filter(Boolean).join(' ') || 'Factura electrónica'}</strong>
            <p>Emitida <time dateTime={invoice.issuedAt}>{invoice.issuedAt.replace('T', ' · ')}</time></p>
            <p>UUID {invoice.fiscalId}</p>
            <p>Subtotal $ {invoice.subtotal} MXN · Total $ {invoice.total} MXN</p>
            <p>Cobrado $ {invoice.paid} MXN · Saldo $ {invoice.balance} MXN</p>
          </div>
          <div className="customer-actions">
            <a href={endpoint + '/' + invoice.fiscalId + '/xml'} download aria-label={'Descargar XML ' + invoice.fiscalId}>Descargar XML</a>
            <button type="button" className="secondary"
              aria-label={'Ver cobros de la factura ' + (invoice.folio ?? invoice.fiscalId)}
              onClick={() => setSelectedId(invoice.fiscalId)}>Ver cobros</button>
          </div>
        </li>)}</ul>}
      {(query.page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de facturas">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!data.hasNext} onClick={() => setQuery({ page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
