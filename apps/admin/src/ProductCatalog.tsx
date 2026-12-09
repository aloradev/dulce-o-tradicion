import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useFormDraft } from './draftGuard'

type Category = { id: string; name: string; version: string }
type Product = Category & { sku: string; categoryId: string; categoryName: string; active: boolean }
type ProductPage = { items: Product[]; hasNext: boolean }
type Editor = { kind: 'product'; value?: Product } | { kind: 'category'; value?: Category }
const base = '/api/catalog'

export function ProductCatalog({ onExpired }: { onExpired: () => Promise<void> }) {
  const [view, setView] = useState<'products' | 'categories'>('products')
  const [query, setQuery] = useState({ search: '', categoryId: '', page: 1 })
  const [filters, setFilters] = useState({ search: '', categoryId: '' })
  const [categories, setCategories] = useState<Category[]>([])
  const [products, setProducts] = useState<ProductPage>({ items: [], hasNext: false })
  const [editor, setEditor] = useState<Editor | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState(false)
  const [notice, setNotice] = useState('')
  const title = useRef<HTMLHeadingElement>(null)
  const draft = useFormDraft()

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal, cache: 'no-store' as const }
    const params = new URLSearchParams({ search: query.search, page: String(query.page) })
    if (query.categoryId) params.set('categoryId', query.categoryId)
    setLoading(true)
    setLoadError(false)
    Promise.all([fetch(base + '/categories', options), fetch(base + '/products?' + params, options)])
      .then(async ([categoryResponse, productResponse]) => {
        if (categoryResponse.status === 401 || productResponse.status === 401) {
          if (!controller.signal.aborted) await onExpired()
          return
        }
        if (!categoryResponse.ok || !productResponse.ok) throw new Error()
        const [categoryRows, productPage]: [Category[], ProductPage] =
          await Promise.all([categoryResponse.json(), productResponse.json()])
        if (controller.signal.aborted) return
        setCategories(categoryRows)
        setProducts(productPage)
      })
      .catch(() => { if (!controller.signal.aborted) setLoadError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query, onExpired])

  function closeEditor() {
    draft.reset()
    setEditor(null)
    setError('')
    requestAnimationFrame(() => title.current?.focus())
  }

  function openEditor(next: Editor) {
    setNotice('')
    setError('')
    setEditor(next)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || saving) return
    const fields = new FormData(event.currentTarget)
    const route = editor.kind === 'product' ? '/products' : '/categories'
    const id = editor.value?.id
    const common = { name: fields.get('name'), version: editor.value?.version ?? null }
    const body = editor.kind === 'category' ? common :
      { ...common, sku: fields.get('sku'), categoryId: fields.get('categoryId'), active: fields.has('active') }
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(base + route + (id ? '/' + id : ''), {
        method: id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(body),
      })
      if (response.status === 401) { await onExpired(); return }
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const detail: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (detail.errors) throw new Error(Object.values(detail.errors).flat().join(' '))
        if (detail.message) throw new Error(detail.message)
      }
      if (!response.ok) throw new Error('No se pudo guardar el registro.')
      setNotice(editor.kind === 'product' ? 'Producto guardado.' : 'Categoría guardada.')
      setQuery(previous => ({ ...previous }))
      closeEditor()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const applied = { ...filters, search: filters.search.trim() }
    setFilters(applied)
    setQuery({ ...applied, page: 1 })
  }

  const categoryName = categories.find(category => category.id === query.categoryId)?.name
  const hasFilters = !!(query.search || query.categoryId)

  return <section className="customer-panel" aria-labelledby="catalog-title">
    <h1 id="catalog-title" ref={title} tabIndex={-1}>Productos y categorías</h1>
    {notice && <p role="status">{notice}</p>}
    {editor ? <form className="customer-form" onSubmit={save} onChange={draft.markChanged}>
      <h2 className="catalog-form-title">{editor.kind === 'product' ?
        (editor.value ? 'Editar producto' : 'Nuevo producto') :
        (editor.value ? 'Editar categoría' : 'Nueva categoría')}</h2>
      <label>Nombre<input name="name" autoFocus required maxLength={editor.kind === 'product' ? 200 : 120}
        defaultValue={editor.value?.name ?? ''}/></label>
      {editor.kind === 'product' && <>
        <label>Clave (SKU)<input name="sku" required maxLength={64} defaultValue={editor.value?.sku ?? ''}/></label>
        <label>Categoría<select className="role-select" name="categoryId" required defaultValue={editor.value?.categoryId ?? ''}>
          <option value="" disabled>Selecciona una categoría</option>
          {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></label>
        <label className="checkbox"><input name="active" type="checkbox" defaultChecked={editor.value?.active ?? true}/> Activo</label>
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions">
        <button disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="secondary" disabled={saving} onClick={closeEditor}>Cancelar</button>
      </div>
    </form> : <>
      <nav className="customer-actions catalog-tabs catalog-section-tabs" aria-label="Secciones del catálogo">
        <button className={view === 'products' ? '' : 'secondary'} aria-pressed={view === 'products'} onClick={() => setView('products')}>Productos</button>
        <button className={view === 'categories' ? '' : 'secondary'} aria-pressed={view === 'categories'} onClick={() => setView('categories')}>Categorías</button>
      </nav>
      {loading && !categories.length ? <p role="status">Cargando catálogo…</p> : loadError ? <>
        <p role="alert">No se pudo cargar el catálogo.</p>
        <button onClick={() => setQuery({ ...query })}>Reintentar</button>
      </> : view === 'categories' ? <>
        <button className="catalog-action" onClick={() => openEditor({ kind: 'category' })}>Nueva categoría</button>
        {categories.length === 0 ? <p role="status">Aún no hay categorías.</p> :
          <ul className="customer-list catalog-list">{categories.map(category => <li key={category.id}>
            <strong>{category.name}</strong>
            <button className="secondary" aria-label={'Editar categoría ' + category.name}
              onClick={() => openEditor({ kind: 'category', value: category })}>Editar</button>
          </li>)}</ul>}
      </> : <>
        {categories.length === 0 ? <>
          <p>Agrega una categoría para registrar tu primer producto.</p>
          <button className="catalog-action" onClick={() => { setView('categories'); openEditor({ kind: 'category' }) }}>Nueva categoría</button>
        </> : <>
          <button className="catalog-action" onClick={() => openEditor({ kind: 'product' })}>Nuevo producto</button>
          <form className="customer-form catalog-filters catalog-search" onSubmit={search}>
            <label>Buscar por nombre o SKU<input name="search" type="search" value={filters.search}
              onChange={event => setFilters({ ...filters, search: event.target.value })} maxLength={200}/></label>
            <label>Categoría<select className="role-select" name="categoryId" value={filters.categoryId}
              onChange={event => setFilters({ ...filters, categoryId: event.target.value })}>
              <option value="">Todas las categorías</option>
              {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
            </select></label>
            <div className="customer-actions catalog-search-actions">
              <button>Buscar</button>
              {hasFilters && <button type="button" className="secondary" onClick={event => {
                event.currentTarget.form?.querySelector('input')?.focus()
                setFilters({ search: '', categoryId: '' })
                setQuery({ search: '', categoryId: '', page: 1 })
              }}>Limpiar filtros</button>}
            </div>
          </form>
        </>}
        {hasFilters && <p>Filtros aplicados <strong>{[query.search, categoryName].filter(Boolean).join(' · ')}</strong></p>}
        {loading ? <p role="status">Cargando productos…</p> : products.items.length === 0 ? <p role="status">
          {hasFilters ? 'No hay productos que coincidan con los filtros.' : 'Aún no hay productos registrados.'}
        </p> :
          <ul className="customer-list catalog-list">{products.items.map(product => <li key={product.id}>
            <div><strong>{product.name}</strong><p>SKU {product.sku}</p><p>{product.categoryName}</p>
              <span className="directory-status" data-active={product.active}>{product.active ? 'Activo' : 'Inactivo'}</span>
            </div>
            <button className="secondary" aria-label={'Editar producto ' + product.name}
              onClick={() => openEditor({ kind: 'product', value: product })}>Editar</button>
          </li>)}</ul>}
        {!loading && (query.page > 1 || products.hasNext) && <nav className="customer-actions" aria-label="Páginas de productos">
          <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
          <span aria-live="polite">Página {query.page}</span>
          <button className="secondary" disabled={!products.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
