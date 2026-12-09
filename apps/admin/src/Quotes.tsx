import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Picker } from './ClientPrices'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'

type QuoteRow = { id: string; number: number; customerName: string; confirmedAt: string | null; subtotal: number }
type Line = { productId: string; productName: string; sku: string; quantity: number; unitPrice: number }
type Quote = QuoteRow & { customerId: string; version: string; notes: string | null; lines: Line[]; orderId?: string | null }
type CustomerOption = { id: string; legalName: string; tradeName: string | null; active: boolean }
type PricedProduct = { id: string; productName: string; sku: string; unitPrice: number; active: boolean }
type Page = { items: QuoteRow[]; hasNext: boolean }
const endpoint = '/api/quotes'
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' })

export function Quotes({ onExpired, onOrder }: { onExpired: () => Promise<void>; onOrder: (id: string) => void }) {
  const [query, setQuery] = useState({ page: 1 })
  const [rows, setRows] = useState<Page>()
  const [quote, setQuote] = useState<Quote>()
  const [choosingCustomer, setChoosingCustomer] = useState(false)
  const [choosingProduct, setChoosingProduct] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [creatingOrder, setCreatingOrder] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  useDraftGuard(dirty)

  function focusTitle() { requestAnimationFrame(() => title.current?.focus()) }

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + query.page, { signal: request.signal, cache: 'no-store' }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const page: Page = await response.json()
      if (!request.signal.aborted) setRows(page)
    }).catch(() => { if (!request.signal.aborted) setLoadError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [query, onExpired])

  async function open(id: string) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(endpoint + '/' + id, { cache: 'no-store' })
      if (response.status === 401) return await onExpired()
      if (!response.ok) throw new Error()
      setQuote(await response.json())
      setDirty(false)
      focusTitle()
    } catch {
      setError('No se pudo abrir la cotización.')
    } finally { setBusy(false) }
  }

  function backToList() {
    if (dirty && !window.confirm('¿Descartar los cambios sin guardar?')) return
    setQuote(undefined)
    setChoosingCustomer(false)
    setChoosingProduct(false)
    setConfirming(false)
    setCreatingOrder(false)
    setDirty(false)
    setError('')
    setNotice('')
    focusTitle()
  }

  function edit(changes: Partial<Pick<Quote, 'notes' | 'lines'>>) {
    setQuote(previous => previous && { ...previous, ...changes })
    setDirty(true)
    setConfirming(false)
    setNotice('')
  }

  async function persist(action: 'save' | 'confirm') {
    if (busy || !quote) return
    const path = quote.id ? endpoint + '/' + quote.id : endpoint
    const confirmingQuote = action === 'confirm'
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(confirmingQuote ? path + '/confirm' : path, {
        method: confirmingQuote || !quote.id ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(confirmingQuote ? { version: quote.version } : {
          customerId: quote.customerId, notes: quote.notes, version: quote.version || null,
          lines: quote.lines.map(line => ({ productId: line.productId, quantity: line.quantity })),
        }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const detail: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (detail.errors) throw new Error(Object.values(detail.errors).flat().join(' '))
        if (detail.message) throw new Error(detail.message)
      }
      if (!response.ok) throw new Error('No se pudo completar la operación.')
      if (confirmingQuote) {
        const confirmation: Pick<Quote, 'confirmedAt' | 'version'> = await response.json()
        setQuote({ ...quote, ...confirmation })
        setConfirming(false)
      } else {
        setQuote(await response.json())
      }
      setDirty(false)
      setNotice(confirmingQuote ? 'Cotización confirmada.' : 'Borrador guardado.')
      setQuery(previous => ({ ...previous }))
      focusTitle()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setBusy(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void persist('save')
  }

  async function createOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!quote?.confirmedAt || busy) return
    const customerReference = new FormData(event.currentTarget).get('customerReference')
    setBusy(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch('/api/orders/from-quote/' + quote.id, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ customerReference }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok) throw new Error('No se pudo generar el pedido. Vuelve a abrir la cotización e intenta de nuevo.')
      const order: { id: string } = await response.json()
      onOrder(order.id)
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setBusy(false) }
  }

  return <section className="customer-panel" aria-labelledby="quotes-title">
    <h1 id="quotes-title" ref={title} tabIndex={-1}>
      {quote ? (quote.number ? 'Cotización ' + quote.number : 'Nueva cotización') : 'Cotizaciones'}
    </h1>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error}</p>}
    {choosingCustomer ? <>
      <h2 className="catalog-form-title">Selecciona un cliente</h2>
      <Picker<CustomerOption> label="Buscar por nombre o RFC" path="/api/customers" onExpired={onExpired}
        describe={item => item.tradeName || item.legalName} onSelect={item => {
          setQuote({ id: '', number: 0, customerId: item.id, customerName: item.tradeName || item.legalName,
            version: '', notes: null, lines: [], subtotal: 0, confirmedAt: null })
          setChoosingCustomer(false)
          focusTitle()
        }}/>
      <button className="secondary" onClick={backToList}>Volver a cotizaciones</button>
    </> : quote ? <>
      <div className="customer-actions catalog-tabs quote-header">
        <div>
          <p className="catalog-form-title">{quote.customerName}</p>
          <span className="quote-status" data-confirmed={!!quote.confirmedAt}>{quote.confirmedAt ? 'Confirmada' : 'Borrador'}</span>
        </div>
        <button className="secondary quote-action" disabled={busy} onClick={backToList}>Volver a cotizaciones</button>
      </div>
      {quote.confirmedAt && (quote.orderId ?
        <button className="quote-action" onClick={() => onOrder(quote.orderId!)}>Ver pedido</button> :
        creatingOrder ? <form className="customer-form catalog-filters" onSubmit={createOrder}>
          <label>Referencia del cliente (opcional)<input name="customerReference" autoFocus maxLength={160}/></label>
          <div className="customer-actions">
            <button disabled={busy}>{busy ? 'Generando pedido…' : 'Crear pedido'}</button>
            <button className="secondary" type="button" disabled={busy}
              onClick={() => { setCreatingOrder(false); focusTitle() }}>Cancelar</button>
          </div>
        </form> : <button className="quote-action" onClick={() => setCreatingOrder(true)}>Generar pedido</button>)}
      {choosingProduct ? <>
        <Picker<PricedProduct> label="Buscar producto por nombre o SKU"
          path={'/api/client-prices?customerId=' + quote.customerId} onExpired={onExpired}
          describe={item => item.sku + ' · ' + item.productName + ' · ' + money.format(item.unitPrice)}
          onSelect={item => {
            if (quote.lines.some(line => line.productId === item.id)) {
              setError('El producto ya está en la cotización. Modifica la cantidad en su partida.')
              return
            }
            edit({ lines: [...quote.lines, { productId: item.id, productName: item.productName,
              sku: item.sku, quantity: 1, unitPrice: item.unitPrice }] })
            setError('')
            setChoosingProduct(false)
            focusTitle()
          }}/>
        <button className="secondary" onClick={() => { setChoosingProduct(false); setError(''); focusTitle() }}>Cancelar búsqueda</button>
      </> : <form onSubmit={submit}>
        <ul className="customer-list quote-items">{quote.lines.map(line => <li key={line.productId}>
          <div><strong>{line.productName}</strong><p>{line.sku} · {money.format(line.unitPrice)} por unidad</p></div>
          {quote.confirmedAt ? <span>Cantidad {line.quantity}</span> : <label>Cantidad de {line.sku}
            <input type="number" min={1} max={100000} required value={line.quantity || ''} disabled={busy}
              onChange={event => edit({ lines: quote.lines.map(item => item.productId === line.productId ?
                { ...item, quantity: Number(event.target.value) } : item) })}/>
          </label>}
          <div className="quote-amount"><span>Importe</span><strong>{money.format(line.unitPrice * line.quantity)}</strong></div>
          {!quote.confirmedAt && <button type="button" className="secondary" disabled={busy} aria-label={'Quitar ' + line.productName}
            onClick={() => edit({ lines: quote.lines.filter(item => item.productId !== line.productId) })}>Quitar</button>}
        </li>)}</ul>
        {!quote.confirmedAt && <button type="button" className="secondary quote-action" disabled={busy || quote.lines.length >= 100}
          onClick={() => { setChoosingProduct(true); setError(''); setConfirming(false); focusTitle() }}>Agregar producto</button>}
        {quote.confirmedAt ? (quote.notes && <p>{quote.notes}</p>) :
          <label className="quote-notes">Notas<textarea rows={3} maxLength={1000} value={quote.notes ?? ''} disabled={busy}
            onChange={event => edit({ notes: event.target.value })}/></label>}
        <p className="quote-total">Subtotal {money.format(quote.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0))}</p>
        {!quote.confirmedAt && <div className="customer-actions quote-actions">
          <button disabled={busy || !quote.lines.length}>{busy ? 'Procesando…' : 'Guardar borrador'}</button>
          {!!quote.id && !dirty && !confirming && <button type="button" className="secondary" disabled={busy}
            onClick={() => setConfirming(true)}>Confirmar cotización</button>}
        </div>}
        {confirming && <>
          <p>Al confirmar, las partidas y sus precios quedan guardados y se cierra la edición.</p>
          <div className="customer-actions quote-actions">
            <button type="button" disabled={busy} onClick={() => void persist('confirm')}>Confirmar y cerrar edición</button>
            <button type="button" disabled={busy} className="secondary" onClick={() => setConfirming(false)}>Cancelar confirmación</button>
          </div>
        </>}
      </form>}
    </> : <>
      <button className="quote-action" disabled={busy} onClick={() => { setChoosingCustomer(true); setError(''); focusTitle() }}>Nueva cotización</button>
      {loading ? <p role="status">Cargando cotizaciones…</p> : loadError ? <>
        <p role="alert">No se pudo cargar la lista.</p>
        <button onClick={() => setQuery({ ...query })}>Reintentar</button>
      </> : rows && <>
        {rows.items.length === 0 ? <p role="status">Aún no hay cotizaciones.</p> :
          <ul className="customer-list quote-list">{rows.items.map(row => <li key={row.id}>
            <div><strong>Cotización {row.number} · {row.customerName}</strong>
              <div><span className="quote-status" data-confirmed={!!row.confirmedAt}>{row.confirmedAt ? 'Confirmada' : 'Borrador'}</span></div>
            </div>
            <div className="quote-amount"><span>Subtotal</span><strong>{money.format(row.subtotal)}</strong></div>
            <button className="secondary quote-action" disabled={busy} aria-label={'Ver cotización ' + row.number}
              onClick={() => void open(row.id)}>Ver cotización</button>
          </li>)}</ul>}
        {(rows.hasNext || query.page > 1) && <nav className="customer-actions" aria-label="Páginas de cotizaciones">
          <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ page: query.page - 1 })}>Anterior</button>
          <span aria-live="polite">Página {query.page}</span>
          <button className="secondary" disabled={!rows.hasNext} onClick={() => setQuery({ page: query.page + 1 })}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
