import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useFormDraft } from './draftGuard'

type DirectoryRow = {
  id: string
  legalName: string
  tradeName: string | null
  taxId: string | null
  active: boolean
}
type DirectoryEntry = DirectoryRow & {
  contact: string | null
  address: string | null
  creditDays: number | null
  version: string
}
type DirectoryPage = { items: DirectoryRow[]; hasNext: boolean }
const emptyEntry: DirectoryEntry = {
  id: '', version: '', legalName: '', tradeName: null, taxId: null, contact: null,
  address: null, creditDays: null, active: true,
}

export function BusinessDirectory({ kind, onExpired }: {
  kind: 'customers' | 'suppliers'
  onExpired: () => Promise<void>
}) {
  const isSupplier = kind === 'suppliers'
  const title = isSupplier ? 'Proveedores' : 'Clientes y hoteles'
  const singular = isSupplier ? 'proveedor' : 'cliente'
  const plural = isSupplier ? 'proveedores' : 'clientes'
  const endpoint = '/api/' + kind
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [searchText, setSearchText] = useState('')
  const [result, setResult] = useState<DirectoryPage>()
  const [editor, setEditor] = useState<DirectoryEntry | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [listError, setListError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const searchInput = useRef<HTMLInputElement>(null)
  const draft = useFormDraft()

  function closeEditor() {
    draft.reset()
    setEditor(null)
    setActionError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  useEffect(() => {
    const controller = new AbortController()
    const params = new URLSearchParams({ search: query.search, page: String(query.page) })
    setLoading(true)
    setListError('')
    fetch(endpoint + '?' + params, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (response.status === 401 && !controller.signal.aborted) return await onExpired()
        if (!response.ok) throw new Error('No se pudieron consultar los ' + plural + '.')
        const data: DirectoryPage = await response.json()
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(() => { if (!controller.signal.aborted) setListError('No se pudieron consultar los ' + plural + '.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query, onExpired, endpoint, plural])

  async function open(id: string) {
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const response = await fetch(endpoint + '/' + id, { cache: 'no-store' })
      if (response.status === 401) return await onExpired()
      if (!response.ok) throw new Error('No se pudo abrir el ' + singular + '.')
      setEditor(await response.json())
    } catch {
      setActionError('No se pudo abrir el ' + singular + '.')
    } finally { setBusy(false) }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || busy) return
    const fields = new FormData(event.currentTarget)
    const credit = String(fields.get('creditDays') ?? '')
    setBusy(true)
    setActionError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(editor.id ? endpoint + '/' + editor.id : endpoint, {
        method: editor.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          legalName: fields.get('legalName'),
          tradeName: fields.get('tradeName'),
          taxId: fields.get('taxId'),
          contact: fields.get('contact'),
          address: fields.get('address'),
          creditDays: credit === '' ? null : Number(credit),
          active: fields.has('active'),
          version: editor.version || null,
        }),
      })
      if (response.status === 401) return await onExpired()
      if (response.status === 409) throw new Error('Otra persona guardó cambios. Cancela la edición y vuelve a abrir el ' + singular + '.')
      if (response.status === 400 && response.headers.get('Content-Type')?.includes('json')) {
        const problem: { errors?: Record<string, string[]> } = await response.json()
        if (problem.errors) throw new Error(Object.values(problem.errors).flat().join(' '))
      }
      if (!response.ok) throw new Error('No se pudo guardar el ' + singular + '.')
      closeEditor()
      setNotice(isSupplier ? 'Proveedor guardado.' : 'Cliente guardado.')
      setQuery(previous => ({ ...previous }))
    } catch (error) {
      setActionError(error instanceof TypeError ? 'No hay conexión con el servidor.' :
        error instanceof Error ? error.message : 'No se pudo guardar el ' + singular + '.')
    } finally { setBusy(false) }
  }

  return <section className="customer-panel" aria-labelledby="directory-title">
    <h1 id="directory-title" ref={heading} tabIndex={-1}>
      {editor ? (editor.id ? 'Editar ' : 'Nuevo ') + singular : title}
    </h1>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert">{actionError}</p>}
    {editor ? <form className="customer-form directory-editor" onSubmit={save} onChange={draft.markChanged} key={editor.id}>
      <label>{isSupplier ? 'Nombre o razón social' : 'Razón social'} (obligatoria)
        <input name="legalName" defaultValue={editor.legalName} autoFocus required maxLength={200}/>
      </label>
      <label>Nombre comercial<input name="tradeName" defaultValue={editor.tradeName ?? ''} maxLength={200}/></label>
      <label>RFC<input name="taxId" defaultValue={editor.taxId ?? ''} maxLength={13}/></label>
      <label>Días de crédito<input name="creditDays" type="number" min={0} max={365} defaultValue={editor.creditDays ?? ''}/></label>
      <label>Contacto<input name="contact" defaultValue={editor.contact ?? ''} maxLength={200}/></label>
      <label>Dirección<input name="address" defaultValue={editor.address ?? ''} maxLength={400}/></label>
      <label className="checkbox"><input name="active" type="checkbox" defaultChecked={editor.active}/> Activo</label>
      <div className="customer-actions directory-actions">
        <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar ' + singular}</button>
        <button type="button" className="secondary" disabled={busy} onClick={closeEditor}>Cancelar</button>
      </div>
    </form> : <>
      <div className="customer-actions directory-actions">
        <form className="directory-search" onSubmit={event => {
          event.preventDefault()
          const search = searchText.trim()
          setSearchText(search)
          setQuery({ search, page: 1 })
        }}>
          <label htmlFor="directory-search">Buscar por nombre o RFC</label>
          <input id="directory-search" ref={searchInput} name="search" type="search" value={searchText}
            onChange={event => setSearchText(event.target.value)} maxLength={200}/>
          <button>Buscar</button>
        </form>
        <button disabled={busy} onClick={() => { setEditor(emptyEntry); setNotice(''); setActionError('') }}>Nuevo {singular}</button>
      </div>
      {query.search && <div className="customer-actions directory-filter">
        <p>Búsqueda aplicada <strong>{query.search}</strong></p>
        <button className="secondary" onClick={() => {
          setSearchText('')
          setQuery({ search: '', page: 1 })
          searchInput.current?.focus()
        }}>Limpiar búsqueda</button>
      </div>}
      {loading ? <p role="status">Cargando {plural}…</p> : listError ? <>
        <p role="alert">{listError}</p>
        <button onClick={() => setQuery({ ...query })}>Reintentar</button>
      </> : result && <>
        {result.items.length === 0 ? <p role="status">
          {query.search ? 'No hay coincidencias para esta búsqueda.' : 'Aún no hay ' + plural + ' registrados.'}
        </p> :
          <ul className="customer-list directory-list">{result.items.map(item => <li key={item.id}>
            <div><strong>{item.tradeName || item.legalName}</strong>
              {item.tradeName && item.tradeName !== item.legalName && <p>{item.legalName}</p>}
              {item.taxId && <p>RFC {item.taxId}</p>}
              <span className="directory-status" data-active={item.active}>{item.active ? 'Activo' : 'Inactivo'}</span>
            </div>
            <button className="secondary" disabled={busy} onClick={() => void open(item.id)} aria-label={'Editar ' + (item.tradeName || item.legalName)}>Editar</button>
          </li>)}</ul>}
        {(query.page > 1 || result.hasNext) && <nav className="customer-actions" aria-label="Paginación">
          <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
          <span aria-live="polite">Página {query.page}</span>
          <button className="secondary" disabled={!result.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
