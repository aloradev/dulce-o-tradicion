import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useConfirmDiscard, useFormDraft } from './draftGuard'

type CustomerOption = { id: string; legalName: string; tradeName: string | null; active: boolean }
type ProductOption = { id: string; sku: string; name: string; active: boolean }
type Price = { productId: string; productName: string; sku: string; active: boolean; unitPrice: number; version: string }
type Page<T> = { items: T[]; hasNext: boolean }
const endpoint = '/api/client-prices'
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })

export function Picker<T extends { id: string; active: boolean }>({ label, path, describe, onSelect, onExpired }: {
  label: string
  path: string
  describe: (item: T) => string
  onSelect: (item: T) => void
  onExpired: () => Promise<void>
}) {
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [result, setResult] = useState<Page<T>>()
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const request = new AbortController()
    const params = new URLSearchParams({ search: query.search, page: String(query.page) })
    setLoading(true)
    setError(false)
    fetch(path + (path.includes('?') ? '&' : '?') + params, { signal: request.signal, cache: 'no-store' }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const data: Page<T> = await response.json()
      if (!request.signal.aborted) setResult(data)
    }).catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [query, path, onExpired])

  return <>
    <form className="customer-actions picker-search" onSubmit={event => {
      event.preventDefault()
      setQuery({ search: String(new FormData(event.currentTarget).get('search')).trim(), page: 1 })
    }}>
      <label className="price-search">{label}<input type="search" name="search" maxLength={200}/></label>
      <button>Buscar</button>
    </form>
    {loading ? <p role="status">Buscando…</p> : error ? <>
      <p role="alert">No se pudo cargar la lista.</p>
      <button onClick={() => setQuery({ ...query })}>Reintentar</button>
    </> : result && <>
      {result.items.length === 0 ? <p role="status">No se encontraron coincidencias.</p> :
        <ul className="customer-list picker-results">{result.items.map(item => <li key={item.id}>
          <strong>{describe(item)}{item.active ? '' : ' · Inactivo'}</strong>
          <button className="secondary" disabled={!item.active} aria-label={'Seleccionar ' + describe(item)}
            onClick={() => onSelect(item)}>Seleccionar</button>
        </li>)}</ul>}
      {(result.hasNext || query.page > 1) && <nav className="customer-actions" aria-label="Páginas de búsqueda">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!result.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
  </>
}

export function ClientPrices({ onExpired }: { onExpired: () => Promise<void> }) {
  const [customer, setCustomer] = useState<CustomerOption | null>(null)
  const [query, setQuery] = useState({ page: 1, search: '' })
  const [searchText, setSearchText] = useState('')
  const [prices, setPrices] = useState<Page<Price>>()
  const [selecting, setSelecting] = useState(false)
  const [editor, setEditor] = useState<{ id: string; title: string; price?: Price }>()
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const customerId = customer?.id
  const draft = useFormDraft()
  const confirmDiscard = useConfirmDiscard()

  useEffect(() => {
    if (!customerId) return
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    const params = new URLSearchParams({ customerId, page: String(query.page), search: query.search })
    fetch(endpoint + '?' + params, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const data: Page<Price> = await response.json()
      if (!request.signal.aborted) setPrices(data)
    }).catch(() => { if (!request.signal.aborted) setLoadError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [customerId, query, onExpired])

  function closeEditor() {
    draft.reset()
    setEditor(undefined)
    setSelecting(false)
    setError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || !customerId || saving) return
    const unitPrice = Number(new FormData(event.currentTarget).get('unitPrice'))
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ customerId, productId: editor.id, unitPrice, version: editor.price?.version ?? null }),
      })
      if (response.status === 401) { await onExpired(); return }
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const detail: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (detail.errors) throw new Error(Object.values(detail.errors).flat().join(' '))
        if (detail.message) throw new Error(detail.message)
      }
      if (!response.ok) throw new Error('No se pudo guardar el precio.')
      setNotice('Precio guardado.')
      setQuery(previous => ({ ...previous }))
      closeEditor()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  return <section className="customer-panel" aria-labelledby="prices-title">
    <h1 id="prices-title" ref={heading} tabIndex={-1}>Precios por cliente</h1>
    {notice && <p role="status">{notice}</p>}
    {!customer ? <Picker<CustomerOption> label="Buscar cliente por nombre o RFC" path="/api/customers"
      describe={item => item.tradeName ? item.tradeName + ' · ' + item.legalName : item.legalName} onExpired={onExpired}
      onSelect={item => {
        setCustomer(item)
        setPrices(undefined)
        setQuery({ page: 1, search: '' })
        setSearchText('')
        requestAnimationFrame(() => heading.current?.focus())
      }}/> : <>
      <div className="customer-actions catalog-tabs mobile-stack">
        <h2 className="catalog-form-title">{customer.tradeName || customer.legalName}</h2>
        <button className="secondary" disabled={saving} onClick={() => {
          if (confirmDiscard?.() === false) return
          setCustomer(null)
          closeEditor()
          setNotice('')
        }}>Cambiar cliente</button>
      </div>
      {editor ? <form className="customer-form" onSubmit={save} onChange={draft.markChanged}>
        <h3>{editor.title}</h3>
        <label>Precio unitario (MXN)<input autoFocus name="unitPrice" type="number" inputMode="decimal" min="0.01"
          max="9999999999.99" step="0.01" required defaultValue={editor.price?.unitPrice}/></label>
        {error && <p role="alert">{error}</p>}
        <div className="customer-actions mobile-stack">
          <button disabled={saving}>{saving ? 'Guardando…' : 'Guardar precio'}</button>
          <button className="secondary" type="button" disabled={saving} onClick={closeEditor}>Cancelar</button>
        </div>
      </form> : selecting ? <>
        <h3>Selecciona un producto</h3>
        <Picker<ProductOption> label="Buscar producto por nombre o SKU" path="/api/catalog/products"
          describe={item => item.sku + ' · ' + item.name} onExpired={onExpired}
          onSelect={item => { setSelecting(false); setEditor({ id: item.id, title: item.name }) }}/>
        <button className="secondary" onClick={closeEditor}>Cancelar</button>
      </> : <>
        <button onClick={() => {
          setNotice('')
          setSelecting(true)
          requestAnimationFrame(() => heading.current?.focus())
        }} className="mobile-full">Asignar precio</button>
        <form className="customer-actions picker-search catalog-filters" onSubmit={event => {
          event.preventDefault()
          const search = searchText.trim()
          setSearchText(search)
          setQuery({ page: 1, search })
        }}>
          <label className="price-search">Buscar precios asignados por nombre o SKU
            <input type="search" name="search" maxLength={200} value={searchText} onChange={event => setSearchText(event.target.value)}/>
          </label>
          <button>Buscar</button>
          {query.search && <button type="button" className="secondary" onClick={event => {
            event.currentTarget.form?.querySelector('input')?.focus()
            setSearchText('')
            setQuery({ page: 1, search: '' })
          }}>Limpiar búsqueda</button>}
        </form>
        {query.search && <p>Búsqueda aplicada <strong>{query.search}</strong></p>}
        {loading || (!prices && !loadError) ? <p role="status">Cargando precios…</p> : loadError ? <>
          <p role="alert">No se pudieron consultar los precios.</p>
          <button onClick={() => setQuery({ ...query })}>Reintentar</button>
        </> : prices && <>
          {prices.items.length === 0 ? <p role="status">{query.search ? 'No hay precios que coincidan con la búsqueda.' :
            'Este cliente aún no tiene precios asignados.'}</p> :
            <ul className="customer-list picker-results">{prices.items.map(price => <li key={price.productId}>
              <div><strong>{price.productName}</strong>
                <p>SKU {price.sku}</p>
                {!price.active && <span className="directory-status">Inactivo</span>}
              </div>
              <div className="quote-amount"><span>Precio unitario</span><strong>{money.format(price.unitPrice)} MXN</strong></div>
              <button className="secondary" disabled={!price.active} aria-label={'Editar precio de ' + price.productName}
                onClick={() => { setNotice(''); setEditor({ id: price.productId, title: price.productName, price }) }}>Editar</button>
            </li>)}</ul>}
          {(prices.hasNext || query.page > 1) && <nav className="customer-actions" aria-label="Páginas de precios">
            <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
            <span aria-live="polite">Página {query.page}</span>
            <button className="secondary" disabled={!prices.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
          </nav>}
        </>}
      </>}
    </>}
  </section>
}
