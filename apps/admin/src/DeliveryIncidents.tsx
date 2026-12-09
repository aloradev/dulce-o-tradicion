import { useEffect, useImperativeHandle, useRef, useState, type FormEvent, type Ref } from 'react'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'

const reasons: Record<string, string> = {
  RecipientUnavailable: 'No había quién recibiera',
  Refused: 'El cliente rechazó la entrega',
  AccessIssue: 'Problema de acceso al lugar',
  Other: 'Otro motivo',
}
const date = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Cancun' })
type Draft = { id: string; reason: string; details: string }
type Incident = Draft & { recordedAt: string }
type Page = { items: Incident[]; hasNext: boolean }

export function DeliveryIncidents({ orderId, onExpired, ref }: {
  orderId: string
  onExpired: () => Promise<void>
  ref?: Ref<{ start: () => void }>
}) {
  const endpoint = '/api/delivery-orders/' + orderId + '/incidents'
  const [page, setPage] = useState(1)
  const [revision, setRevision] = useState(0)
  const [data, setData] = useState<Page>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [saving, setSaving] = useState(false)
  const [retry, setRetry] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const reasonInput = useRef<HTMLSelectElement>(null)
  useDraftGuard(!!(draft?.reason || draft?.details))

  function start() {
    if (draft) {
      if (reasonInput.current?.disabled) heading.current?.focus()
      else reasonInput.current?.focus()
      return
    }
    setNotice('')
    setDraft({ id: crypto.randomUUID(), reason: '', details: '' })
  }
  useImperativeHandle(ref, () => ({ start }))

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + page, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const result: Page = await response.json()
      if (!request.signal.aborted) setData(result)
    }).catch(() => { if (!request.signal.aborted) setLoadError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [endpoint, onExpired, page, revision])

  function close() {
    setDraft(undefined)
    setRetry(false)
    setError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  function reload() {
    setPage(1)
    setRevision(value => value + 1)
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || saving) return
    if (!draft.reason || !draft.details.trim()) {
      setError('Selecciona un motivo y describe lo ocurrido.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      setRetry(true)
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify(draft),
      })
      if (response.status === 401) return await onExpired()
      if (response.status >= 500) throw new TypeError()
      if (!response.ok) {
        setRetry(false)
        const result: { message?: string; errors?: Record<string, string[]> } =
          response.headers.get('Content-Type')?.includes('json') ? await response.json() : {}
        throw new Error(result.message ?? (result.errors ? Object.values(result.errors).flat().join(' ') :
          'No se pudo registrar la incidencia.'))
      }
      setNotice('Incidencia registrada.')
      close()
      reload()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar el registro. Reintenta para verificar la misma incidencia.')
    } finally { setSaving(false) }
  }

  return <section className="catalog-filters order-deliveries" aria-labelledby="delivery-incidents-title">
    <h2 className="catalog-form-title" id="delivery-incidents-title" ref={heading} tabIndex={-1}>Incidencias de entrega</h2>
    {notice && <p role="status">{notice}</p>}
    {draft ? <form className="customer-form catalog-filters" onSubmit={save}>
      <label>Motivo
        <select className="role-select" ref={reasonInput} autoFocus required value={draft.reason} disabled={saving || retry}
          onChange={event => setDraft({ ...draft, reason: event.target.value })}>
          <option value="">Selecciona un motivo</option>
          {Object.entries(reasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="quote-notes">Qué ocurrió
        <textarea required rows={3} maxLength={500} value={draft.details} disabled={saving || retry}
          onChange={event => setDraft({ ...draft, details: event.target.value })}/>
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions">
        <button disabled={saving}>{saving ? 'Guardando…' : retry ? 'Reintentar registro' : 'Guardar incidencia'}</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => {
          close()
          if (retry) reload()
        }}>{retry ? 'Consultar historial' : 'Cancelar'}</button>
      </div>
    </form> : <button type="button" className="secondary" onClick={start}>Registrar incidencia</button>}
    {loading ? <p role="status">Consultando historial de incidencias.</p> : loadError ? <>
      <p role="alert">No se pudo consultar el historial.</p>
      <button type="button" className="secondary" onClick={reload}>Reintentar consulta</button>
    </> : data && <>
      {data.items.length === 0 ? <p>Aún no hay incidencias registradas.</p> :
        <ul className="customer-list">{data.items.map(item => <li key={item.id}>
          <div>
            <strong>{reasons[item.reason] ?? 'Incidencia de entrega'}</strong>
            <p><time dateTime={item.recordedAt}>{date.format(new Date(item.recordedAt))}</time></p>
            <p>{item.details}</p>
          </div>
        </li>)}</ul>}
      {(page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de incidencias">
        <button className="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</button>
        <span aria-live="polite">Página {page}</span>
        <button className="secondary" disabled={!data.hasNext} onClick={() => setPage(page + 1)}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
