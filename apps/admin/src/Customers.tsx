import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'

type CustomerRow = {
  id: string
  legalName: string
  tradeName: string | null
  taxId: string | null
  active: boolean
}
type Customer = CustomerRow & {
  contact: string | null
  address: string | null
  creditDays: number | null
  version: string
}
type CustomerPage = { items: CustomerRow[]; hasNext: boolean }
const endpoint = '/api/customers'
const emptyCustomer: Customer = {
  id: '', version: '', legalName: '', tradeName: null, taxId: null, contact: null,
  address: null, creditDays: null, active: true,
}

export function Customers({ onExpired }: { onExpired: () => Promise<void> }) {
  const [query, setQuery] = useState({ search: '', page: 1 })
  const [result, setResult] = useState<CustomerPage>()
  const [editor, setEditor] = useState<Customer | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [listError, setListError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  function closeEditor() {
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
        if (!response.ok) throw new Error('No se pudieron consultar los clientes.')
        const data: CustomerPage = await response.json()
        if (!controller.signal.aborted) setResult(data)
      })
      .catch(() => { if (!controller.signal.aborted) setListError('No se pudieron consultar los clientes.') })
      .finally(() => { if (!controller.signal.aborted) setLoading(false) })
    return () => controller.abort()
  }, [query, onExpired])

  async function open(id: string) {
    setBusy(true)
    setActionError('')
    setNotice('')
    try {
      const response = await fetch(endpoint + '/' + id, { cache: 'no-store' })
      if (response.status === 401) return await onExpired()
      if (!response.ok) throw new Error('No se pudo abrir el cliente.')
      setEditor(await response.json())
    } catch {
      setActionError('No se pudo abrir el cliente.')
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
      if (response.status === 409) throw new Error('Otra persona guardó cambios. Cierra la edición y vuelve a abrir el cliente.')
      if (response.status === 400 && response.headers.get('Content-Type')?.includes('json')) {
        const problem: { errors?: Record<string, string[]> } = await response.json()
        if (problem.errors) throw new Error(Object.values(problem.errors).flat().join(' '))
      }
      if (!response.ok) throw new Error('No se pudo guardar el cliente.')
      closeEditor()
      setNotice('Cliente guardado.')
      setQuery(previous => ({ ...previous }))
    } catch (error) {
      setActionError(error instanceof TypeError ? 'No hay conexión con el servidor.' :
        error instanceof Error ? error.message : 'No se pudo guardar el cliente.')
    } finally { setBusy(false) }
  }

  return <section className="customer-panel" aria-labelledby="customers">
    <h2 id="customers" ref={heading} tabIndex={-1}>Clientes y hoteles</h2>
    {notice && <p role="status">{notice}</p>}
    {actionError && <p role="alert">{actionError}</p>}
    {editor ? <form className="customer-form" onSubmit={save} key={editor.id}>
      <h3>{editor.id ? 'Editar cliente' : 'Nuevo cliente'}</h3>
      <label>Razón social (obligatoria)<input name="legalName" defaultValue={editor.legalName} autoFocus required maxLength={200}/></label>
      <label>Nombre comercial<input name="tradeName" defaultValue={editor.tradeName ?? ''} maxLength={200}/></label>
      <label>RFC<input name="taxId" defaultValue={editor.taxId ?? ''} maxLength={13}/></label>
      <label>Días de crédito<input name="creditDays" type="number" min={0} max={365} defaultValue={editor.creditDays ?? ''}/></label>
      <label>Contacto<input name="contact" defaultValue={editor.contact ?? ''} maxLength={200}/></label>
      <label>Dirección<input name="address" defaultValue={editor.address ?? ''} maxLength={400}/></label>
      <label className="checkbox"><input name="active" type="checkbox" defaultChecked={editor.active}/> Activo</label>
      <div className="customer-actions">
        <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar cliente'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={closeEditor}>Cancelar</button>
      </div>
    </form> : <>
      <div className="customer-actions">
        <form onSubmit={event => {
          event.preventDefault()
          setQuery({ search: String(new FormData(event.currentTarget).get('search')).trim(), page: 1 })
        }}>
          <label htmlFor="customer-search">Buscar por nombre o RFC</label>
          <div className="customer-actions">
            <input id="customer-search" name="search" type="search" maxLength={200}/>
            <button>Buscar</button>
          </div>
        </form>
        <button disabled={busy} onClick={() => { setEditor(emptyCustomer); setNotice(''); setActionError('') }}>Nuevo cliente</button>
      </div>
      {loading ? <p role="status">Cargando clientes…</p> : listError ? <>
        <p role="alert">{listError}</p>
        <button onClick={() => setQuery({ ...query })}>Reintentar</button>
      </> : result && <>
        {result.items.length === 0 ? <p role="status">No se encontraron clientes.</p> :
          <ul className="customer-list">{result.items.map(item => <li key={item.id}>
            <div><strong>{item.tradeName || item.legalName}</strong>
              <p>{item.tradeName ? item.legalName + ' · ' : ''}{item.taxId ? item.taxId + ' · ' : ''}{item.active ? 'Activo' : 'Inactivo'}</p>
            </div>
            <button className="secondary" disabled={busy} onClick={() => void open(item.id)} aria-label={'Editar ' + (item.tradeName || item.legalName)}>Editar</button>
          </li>)}</ul>}
        {(query.page > 1 || result.hasNext) && <nav className="customer-actions" aria-label="Paginación">
          <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ ...query, page: query.page - 1 })}>Anterior</button>
          <span>Página {query.page}</span>
          <button className="secondary" disabled={!result.hasNext} onClick={() => setQuery({ ...query, page: query.page + 1 })}>Siguiente</button>
        </nav>}
      </>}
    </>}
  </section>
}
