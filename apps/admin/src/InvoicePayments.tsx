import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'

type Payment = { id: string; amount: string; receivedOn: string; reference: string | null }
type PaymentPage = { items: Payment[]; hasNext: boolean }
type Draft = { id: string; amount: string; receivedOn: string; reference: string }

export function InvoicePayments({ endpoint, balance, onRecorded, onClose, onExpired }: {
  endpoint: string
  balance: string
  onRecorded: () => void
  onClose: () => void
  onExpired: () => Promise<void>
}) {
  const [query, setQuery] = useState({ page: 1 })
  const [data, setData] = useState<PaymentPage>()
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(false)
  const [draft, setDraft] = useState<Draft>()
  const [saving, setSaving] = useState(false)
  const [retry, setRetry] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    const request = new AbortController()
    setLoading(true)
    setLoadError(false)
    fetch(endpoint + '?page=' + query.page, { cache: 'no-store', signal: request.signal }).then(async response => {
      if (response.status === 401 && !request.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const result: PaymentPage = await response.json()
      if (!request.signal.aborted) setData(result)
    }).catch(() => { if (!request.signal.aborted) setLoadError(true) })
      .finally(() => { if (!request.signal.aborted) setLoading(false) })
    return () => request.abort()
  }, [endpoint, onExpired, query])

  useEffect(() => { heading.current?.focus() }, [])

  function closeForm() {
    setDraft(undefined)
    setRetry(false)
    setError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  function reload() {
    setQuery({ page: 1 })
    onRecorded()
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft || saving) return
    const amount = draft.amount.trim().replace(',', '.')
    if (!/^\d{1,18}(\.\d{1,6})?$/.test(amount) || !/[1-9]/.test(amount)) {
      setError('Captura un importe positivo con hasta seis decimales.')
      return
    }
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      setRetry(true)
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ ...draft, amount }),
      })
      if (response.status === 401) return await onExpired()
      if (response.status >= 500) throw new TypeError()
      if (!response.ok) {
        setRetry(false)
        const result: { message?: string; errors?: Record<string, string[]> } =
          response.headers.get('Content-Type')?.includes('json') ? await response.json() : {}
        throw new Error(result.message ?? (result.errors ? Object.values(result.errors).flat().join(' ') :
          'No se pudo guardar el cobro.'))
      }
      setNotice(response.status === 201 ? 'Cobro registrado.' : 'Este cobro ya estaba registrado.')
      closeForm()
      reload()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar el cobro. Reintenta para verificar el mismo registro.')
    } finally { setSaving(false) }
  }

  return <section className="catalog-filters" aria-labelledby="invoice-payments-title">
    <h3 className="catalog-form-title" id="invoice-payments-title" ref={heading} tabIndex={-1}>Cobros de la factura</h3>
    <p>Saldo pendiente <strong>$ {balance} MXN</strong></p>
    {notice && <p role="status">{notice}</p>}
    {draft ? <form className="customer-form catalog-filters" onSubmit={save}>
      <label>Importe recibido (MXN)
        <input autoFocus required type="text" inputMode="decimal" maxLength={25} value={draft.amount} disabled={saving || retry}
          onChange={event => setDraft({ ...draft, amount: event.target.value })}/>
      </label>
      <label>Fecha de recepción
        <input required type="date" value={draft.receivedOn} disabled={saving || retry}
          onChange={event => setDraft({ ...draft, receivedOn: event.target.value })}/>
      </label>
      <label>Referencia (opcional)
        <input maxLength={160} value={draft.reference} disabled={saving || retry}
          onChange={event => setDraft({ ...draft, reference: event.target.value })}/>
      </label>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions">
        <button disabled={saving}>{saving ? 'Guardando…' : retry ? 'Reintentar registro' : 'Guardar cobro'}</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => {
          closeForm()
          reload()
        }}>{retry ? 'Consultar historial y saldo' : 'Cancelar captura'}</button>
      </div>
    </form> : <div className="customer-actions">
      {balance !== '0.00' && <button type="button" onClick={() => {
        setNotice('')
        setDraft({ id: crypto.randomUUID(), amount: '', receivedOn: '', reference: '' })
      }}>Registrar cobro</button>}
      <button type="button" className="secondary" onClick={onClose}>Cerrar cobros</button>
    </div>}
    {loading ? <p role="status">Consultando cobros.</p> : loadError ? <>
      <p role="alert">No se pudieron consultar los cobros.</p>
      <button type="button" className="secondary" onClick={reload}>Reintentar consulta</button>
    </> : data && <>
      {data.items.length === 0 ? <p>Aún no hay cobros registrados.</p> :
        <ul className="customer-list">{data.items.map(payment => <li key={payment.id}>
          <div><strong>$ {payment.amount} MXN</strong>
            <p><time dateTime={payment.receivedOn}>{payment.receivedOn.split('-').reverse().join('/')}</time>
              {payment.reference && ' · ' + payment.reference}</p></div>
        </li>)}</ul>}
      {(query.page > 1 || data.hasNext) && <nav className="customer-actions" aria-label="Páginas de cobros">
        <button className="secondary" disabled={query.page === 1} onClick={() => setQuery({ page: query.page - 1 })}>Anterior</button>
        <span aria-live="polite">Página {query.page}</span>
        <button className="secondary" disabled={!data.hasNext} onClick={() => setQuery({ page: query.page + 1 })}>Siguiente</button>
      </nav>}
    </>}
  </section>
}
