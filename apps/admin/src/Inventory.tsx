import { useEffect, useRef, useState, type FormEvent } from 'react'

type Stock = { id: string; sku: string; name: string; active: boolean; quantity: number }
type Entry = {
  id: string; quantity: number; receivedAt: string; receiptNumber: number
  purchaseId: string; reference: string | null
}
type Page<T> = { items: T[]; hasNext: boolean }
type EntryPage = Page<Entry> & { product: Pick<Stock, 'id' | 'sku' | 'name'> }
const path = '/api/inventory'
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Cancun' })
const units = new Intl.NumberFormat('es-MX')

export function Inventory({ onExpired, onPurchase }: {
  onExpired: () => Promise<void>
  onPurchase: (id: string) => void
}) {
  const [query, setQuery] = useState({ page: 1, search: '' })
  const [detail, setDetail] = useState<{ id: string; page: number }>()
  const [stock, setStock] = useState<Page<Stock>>()
  const [entries, setEntries] = useState<EntryPage>()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [revision, setRevision] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const url = detail ? path + '/' + detail.id + '/entries?page=' + detail.page :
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
      if (detail) setEntries(data as EntryPage)
      else setStock(data as Page<Stock>)
    }).catch(() => { if (!request.signal.aborted) setError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [url, detail, revision, onExpired])

  function open(id?: string) {
    setDetail(id ? { id, page: 1 } : undefined)
    setEntries(undefined)
    setLoading(true)
    requestAnimationFrame(() => heading.current?.focus())
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get('search')).trim()
    setQuery({ page: 1, search: term })
    setRevision(previous => previous + 1)
  }

  const page = detail?.page ?? query.page
  const result = detail ? entries : stock
  function changePage(next: number) {
    if (detail) setDetail({ ...detail, page: next })
    else setQuery({ ...query, page: next })
  }

  return <section className="customer-panel" aria-labelledby="inventory-title">
    <h1 id="inventory-title" ref={heading} tabIndex={-1}>{detail ? 'Historial de entradas' : 'Inventario'}</h1>
    {detail ? <button className="secondary" onClick={() => open()}>Volver a inventario</button> : <>
      <p>Las existencias registradas reflejan las recepciones de compras.</p>
      <form className="customer-actions catalog-filters" onSubmit={search}>
        <label className="price-search">Buscar producto por nombre o SKU
          <input type="search" name="search" defaultValue={query.search} maxLength={200}/>
        </label>
        <button>Buscar</button>
      </form>
    </>}
    {loading ? <p role="status">Consultando {detail ? 'entradas' : 'existencias'}…</p> : error ? <>
      <p role="alert">No se pudo consultar el inventario.</p>
      <button onClick={() => setRevision(previous => previous + 1)}>Reintentar</button>
    </> : <>
      {detail && entries ? <>
        <h2 className="catalog-form-title catalog-filters">{entries.product.sku} · {entries.product.name}</h2>
        {!entries.items.length ? <p role="status">Este producto aún no tiene entradas registradas.</p> :
          <ul className="customer-list">{entries.items.map(entry => <li className="quote-line" key={entry.id}>
            <div><strong>Recepción {entry.receiptNumber} · +{units.format(entry.quantity)} u.</strong>
              <p>{date.format(new Date(entry.receivedAt))}{entry.reference && ' · ' + entry.reference}</p>
            </div>
            <button className="secondary" aria-label={'Ver compra de la recepción ' + entry.receiptNumber}
              onClick={() => onPurchase(entry.purchaseId)}>Ver compra</button>
          </li>)}</ul>}
      </> : stock && <>
        {!stock.items.length ? <p role="status">No se encontraron productos.</p> :
          <ul className="customer-list">{stock.items.map(product => <li className="quote-line" key={product.id}>
            <div><strong>{product.name}</strong><p>{product.sku}{!product.active && ' · Inactivo'}</p></div>
            <span>{units.format(product.quantity)} u.</span>
            <button className="secondary" aria-label={'Ver entradas de ' + product.name}
              onClick={() => open(product.id)}>Ver entradas</button>
          </li>)}</ul>}
      </>}
      {result && (result.hasNext || page > 1) && <nav className="customer-actions" aria-label="Páginas de inventario">
        <button className="secondary" disabled={page === 1} onClick={() => changePage(page - 1)}>Anterior</button>
        <span aria-live="polite">Página {page}</span>
        <button className="secondary" disabled={!result.hasNext} onClick={() => changePage(page + 1)}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
