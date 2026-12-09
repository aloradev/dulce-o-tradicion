import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useFormDraft } from './draftGuard'

type Reservation = {
  id: string; sku: string; productName: string; pending: number; reserved: number; available: number
}
const units = new Intl.NumberFormat('es-MX')

export function OrderReservations({ orderId, onExpired, stockRevision, onStockChange }: {
  orderId: string; onExpired: () => Promise<void>; stockRevision: number; onStockChange: () => void
}) {
  const endpoint = '/api/orders/' + orderId + '/reservations'
  const [rows, setRows] = useState<Reservation[]>([])
  const [editor, setEditor] = useState<{ line: Reservation; requestId: string }>()
  const [revision, setRevision] = useState(0)
  const [waiting, setWaiting] = useState(true)
  const [saving, setSaving] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  const draft = useFormDraft()

  useEffect(() => {
    const controller = new AbortController()
    setWaiting(true)
    setLoadError(false)
    fetch(endpoint, { cache: 'no-store', signal: controller.signal }).then(async response => {
      if (response.status === 401 && !controller.signal.aborted) return await onExpired()
      if (!response.ok) throw new Error()
      const data: Reservation[] = await response.json()
      if (!controller.signal.aborted) setRows(data)
    }).catch(() => { if (!controller.signal.aborted) setLoadError(true) })
      .finally(() => { if (!controller.signal.aborted) setWaiting(false) })
    return () => controller.abort()
  }, [endpoint, revision, stockRevision, onExpired])

  function close() {
    draft.reset()
    setEditor(undefined)
    setError('')
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editor || saving) return
    const quantity = Number(new FormData(event.currentTarget).get('quantity'))
    setSaving(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch(endpoint + '/' + editor.line.id, {
        method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({ id: editor.requestId, expected: editor.line.reserved, quantity }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const data: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (data.errors) throw new Error(Object.values(data.errors).flat().join(' '))
        if (data.message) throw new Error(data.message)
      }
      if (!response.ok) throw new Error('No se pudo guardar la reserva.')
      setNotice('Reserva actualizada.')
      close()
      setWaiting(true)
      onStockChange()
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setSaving(false) }
  }

  return <section className="catalog-filters" aria-labelledby="order-reservations">
    <h2 className="catalog-form-title" id="order-reservations" ref={heading} tabIndex={-1}>Reservas de inventario</h2>
    {notice && <p role="status">{notice}</p>}
    {waiting && !editor ? <p role="status">Consultando reservas…</p> : loadError && !editor ? <>
      <p role="alert">No se pudieron consultar las reservas.</p>
      <button className="secondary" onClick={() => setRevision(previous => previous + 1)}>Reintentar</button>
    </> : editor ? <form onSubmit={save} onChange={draft.markChanged} className="customer-form catalog-filters">
      <h3>{editor.line.sku} · {editor.line.productName}</h3>
      <label>Unidades reservadas para este pedido
        <input name="quantity" type="number" min={0} max={Math.min(editor.line.pending, editor.line.reserved + editor.line.available)}
          step={1} defaultValue={editor.line.reserved} required autoFocus disabled={saving}/>
      </label>
      <p>Captura 0 para liberar toda la reserva de esta partida.</p>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions">
        <button disabled={saving}>{saving ? 'Guardando…' : 'Guardar reserva'}</button>
        <button type="button" className="secondary" disabled={saving} onClick={close}>Cancelar</button>
        <button type="button" className="secondary" disabled={saving} onClick={() => {
          close(); setRevision(previous => previous + 1)
        }}>Consultar saldo vigente</button>
      </div>
    </form> : <ul className="customer-list">{rows.map(line => <li className="quote-line" key={line.id}>
      <div><strong>{line.productName}</strong>
        <p>{line.sku} · Reservadas {units.format(line.reserved)} de {units.format(line.pending)} pendientes · Disponibles {units.format(line.available)}</p>
      </div>
      <button className="secondary" aria-label={'Ajustar reserva de ' + line.productName}
        disabled={!line.pending || (!line.available && !line.reserved)} onClick={() => {
          setNotice(''); setEditor({ line, requestId: crypto.randomUUID() })
        }}>Ajustar reserva</button>
    </li>)}</ul>}
  </section>
}
