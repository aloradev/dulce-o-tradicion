import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { InvoicePayments } from './InvoicePayments'
import { useConfirmDiscard, useDraftGuard } from './draftGuard'
import { formatMxn } from './money'
import { describeServerFailure } from './apiFailure'

type Invoice = {
  fiscalId: string; issuedAt: string; series: string | null; folio: string | null
  total: string; subtotal: string; paid: string; balance: string
}
type Page = { items: Invoice[]; hasNext: boolean }
const maxXmlBytes = 1_048_576

function validateFile(file: File) {
  if (!file.name.toLowerCase().endsWith('.xml')) return 'Selecciona el archivo .xml de la factura emitida en CONTPAQi.'
  if (file.size === 0) return 'El archivo está vacío. Vuelve a descargar el XML desde CONTPAQi.'
  if (file.size > maxXmlBytes) return 'El XML supera el límite de 1 MB.'
}

async function importError(response: Response) {
  const mediaType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (mediaType === 'application/json' || mediaType?.endsWith('+json')) {
    const problem: { message?: string; errors?: Record<string, string[]> } | null = await response.json().catch(() => null)
    const message = problem?.message || (problem?.errors && Object.values(problem.errors).flat().join(' '))
    if (message) return message
  }

  switch (response.status) {
    case 400: return 'No se pudo validar la solicitud. Recarga el pedido e intenta de nuevo.'
    case 403: return 'Tu cuenta no tiene permiso para adjuntar facturas.'
    case 404: return 'El pedido ya no está disponible. Vuelve al listado y ábrelo de nuevo.'
    case 409: return 'El UUID ya está registrado con otro archivo o en otro pedido.'
    case 413: return 'El XML supera el límite de 1 MB.'
    case 415: return 'Selecciona el archivo XML de la factura.'
    default: return 'No se pudo vincular la factura.'
  }
}

export function OrderInvoices({ orderId, onExpired, onFinancialChange, onReceivable }: {
  orderId: string
  onExpired: () => Promise<void>
  onFinancialChange: () => void
  onReceivable?: (fiscalId: string) => void
}) {
  const endpoint = '/api/orders/' + orderId + '/invoices'
  const [query, setQuery] = useState({ page: 1 })
  const [data, setData] = useState<Page>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [file, setFile] = useState<File>()
  const [error, setError] = useState<{ message: string; uncertain?: boolean }>()
  const [notice, setNotice] = useState<{ message: string; fiscalId?: string }>()
  const [selectedId, setSelectedId] = useState<string>()
  const heading = useRef<HTMLHeadingElement>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const confirmDiscard = useConfirmDiscard()
  // A file chosen from disk can be selected again. Warn inside the panel without an unload hook.
  useDraftGuard(!!file, false)

  function chooseFile(next?: File) {
    setNotice(undefined)
    const message = next && validateFile(next)
    setError(message ? { message } : undefined)
    setFile(message ? undefined : next)
    if (message && fileInput.current) fileInput.current.value = ''
  }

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
    if (saving || !file) return
    setNotice(undefined)
    setError(undefined)
    setSaving(true)
    try {
      // Read the file locally first so a disk error cannot look like an ambiguous server response.
      const bytes = await file.arrayBuffer().catch(() => {
        throw new Error('No se pudo leer el archivo seleccionado. Guarda una copia local y vuelve a elegirla.')
      })
      const token = await readCsrfToken()
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/xml', 'X-CSRF-TOKEN': token }, body: bytes,
      }).catch(() => null)
      if (!response || response.status >= 500) {
        const message = response ?
          await describeServerFailure(response, 'El servidor no pudo confirmar la vinculación.') :
          'La conexión se interrumpió al adjuntar el XML.'
        setError({ message: message + ' Consulta las facturas del pedido o reintenta con este XML.', uncertain: true })
        return
      }
      if (response.status === 401) return await onExpired()
      if (!response.ok) throw new Error(await importError(response))
      const receipt: { fiscalId?: string } | null = await response.json().catch(() => null)
      if (fileInput.current) fileInput.current.value = ''
      setFile(undefined)
      setNotice({
        message: response.status === 201 ? 'Factura vinculada al pedido. Ya puedes consultarla en Cuentas por cobrar.' :
          'Esta factura ya estaba vinculada. Puedes consultar su saldo en Cuentas por cobrar.',
        fiscalId: receipt?.fiscalId,
      })
      setQuery({ page: 1 })
      onFinancialChange()
    } catch (cause) {
      setError({ message: cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo preparar la vinculación. Revisa tu conexión e intenta de nuevo.' })
    } finally { setSaving(false) }
  }

  const selected = data?.items.find(invoice => invoice.fiscalId === selectedId)

  return <section className="catalog-filters order-deliveries" aria-labelledby="order-invoices-title">
    <h2 className="catalog-form-title" id="order-invoices-title" ref={heading} tabIndex={-1}>Facturas del pedido</h2>
    {!selected && <>
      <form className="invoice-upload catalog-filters" onSubmit={upload}>
        <h3>Adjuntar factura</h3>
        <p id="invoice-file-help">Selecciona el XML de la factura emitida en CONTPAQi. Se admite CFDI 4.0 de ingreso en MXN, hasta 1 MB.</p>
        <div className="customer-actions">
          <label className="invoice-file-picker">
            <span>Archivo XML</span>
            <input type="file" accept=".xml,application/xml,text/xml" ref={fileInput} disabled={saving}
              aria-describedby="invoice-file-help" onChange={event => chooseFile(event.target.files?.[0])}/>
          </label>
          <button type="submit" disabled={saving || !file}>
            {saving ? 'Vinculando…' : error?.uncertain ? 'Reintentar vinculación' : 'Vincular factura'}
          </button>
        </div>
        {file && <p role="status">Archivo seleccionado <strong>{file.name}</strong></p>}
        {!notice && <p>La factura aparece en Cuentas por cobrar en cuanto queda vinculada al pedido.</p>}
        {error && <p role="alert">{error.message}</p>}
        {error?.uncertain && <button className="secondary" type="button" onClick={() => {
          setQuery({ page: 1 })
          onFinancialChange()
        }}>
          Actualizar facturas del pedido
        </button>}
        {notice && <>
          <p role="status">{notice.message}</p>
          {notice.fiscalId && onReceivable && <button className="secondary" type="button"
            onClick={() => onReceivable(notice.fiscalId!)}>Ver en Cuentas por cobrar</button>}
        </>}
      </form>
    </>}
    {selected ? <>
      <p>Factura {[selected.series, selected.folio].filter(Boolean).join(' ') || selected.fiscalId}</p>
      {loadError && <p role="alert">No se pudo actualizar la lista de facturas.</p>}
      <InvoicePayments key={selected.fiscalId} endpoint={endpoint + '/' + selected.fiscalId + '/payments'}
      onRecorded={() => {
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
            <p>Total {formatMxn(invoice.total)} · Cobrado {formatMxn(invoice.paid)}</p>
            <p><strong>Saldo {formatMxn(invoice.balance)}</strong></p>
          </div>
          <div className="customer-actions">
            <a href={endpoint + '/' + invoice.fiscalId + '/xml'} download aria-label={'Descargar XML ' + invoice.fiscalId}>Descargar XML</a>
            <button type="button" className="secondary" disabled={saving}
              aria-label={'Ver cobros de la factura ' + (invoice.folio ?? invoice.fiscalId)}
              onClick={() => {
                if (file && confirmDiscard?.() === false) return
                setFile(undefined)
                setError(undefined)
                setSelectedId(invoice.fiscalId)
              }}>Ver cobros</button>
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
