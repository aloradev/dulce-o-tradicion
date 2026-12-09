import { useRef, useState, type FormEvent } from 'react'
import { Picker } from './ClientPrices'
import { readCsrfToken } from './session'
import { useDraftGuard } from './draftGuard'

type Customer = { id: string; legalName: string; tradeName: string | null; active: boolean }
type Product = { id: string; sku: string; productName: string; unitPrice: number; active: boolean }
type Line = Product & { quantity: number }
const money = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', currencyDisplay: 'code' })

export function DirectOrderForm({ onCancel, onCreated, onExpired }: {
  onCancel: () => void
  onCreated: (id: string) => void
  onExpired: () => Promise<void>
}) {
  const [requestId] = useState(() => crypto.randomUUID())
  const [customer, setCustomer] = useState<Customer>()
  const [lines, setLines] = useState<Line[]>([])
  const [reference, setReference] = useState('')
  const [picking, setPicking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const heading = useRef<HTMLHeadingElement>(null)
  useDraftGuard(lines.length > 0 || !!reference)

  function focusHeading() {
    requestAnimationFrame(() => heading.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !customer || !lines.length) return
    setBusy(true)
    setError('')
    try {
      const token = await readCsrfToken()
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
        body: JSON.stringify({
          id: requestId, customerId: customer.id, customerReference: reference,
          lines: lines.map(line => ({ productId: line.id, quantity: line.quantity, unitPrice: line.unitPrice })),
        }),
      })
      if (response.status === 401) return await onExpired()
      if (!response.ok && response.headers.get('Content-Type')?.includes('json')) {
        const detail: { message?: string; errors?: Record<string, string[]> } = await response.json()
        if (detail.errors) throw new Error(Object.values(detail.errors).flat().join(' '))
        if (detail.message) throw new Error(detail.message)
      }
      if (!response.ok) throw new Error('No se pudo registrar el pedido.')
      const order: { id: string } = await response.json()
      onCreated(order.id)
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión e intenta de nuevo.')
    } finally { setBusy(false) }
  }

  return <>
    <h2 className="catalog-form-title" ref={heading} tabIndex={-1}>{!customer ? 'Selecciona un cliente' :
      picking ? 'Selecciona un producto' : customer.tradeName || customer.legalName}</h2>
    {error && <p role="alert">{error}</p>}
    {!customer ? <>
      <Picker<Customer> label="Buscar cliente por nombre o RFC" path="/api/customers" onExpired={onExpired}
        describe={item => item.tradeName || item.legalName} onSelect={item => { setCustomer(item); focusHeading() }}/>
      <button className="secondary" onClick={onCancel}>Volver a pedidos</button>
    </> : picking ? <>
      <Picker<Product> label="Buscar producto por nombre o SKU" path={'/api/client-prices?customerId=' + customer.id}
        onExpired={onExpired} describe={item => item.sku + ' · ' + item.productName + ' · ' + money.format(item.unitPrice)}
        onSelect={item => {
          if (lines.some(line => line.id === item.id)) {
            setError('El producto ya está en el pedido. Cambia la cantidad en su partida.')
            return
          }
          setLines([...lines, { ...item, quantity: 1 }])
          setPicking(false)
          setError('')
          focusHeading()
        }}/>
      <button className="secondary" onClick={() => { setPicking(false); setError(''); focusHeading() }}>Volver al pedido</button>
    </> : <form onSubmit={save}>
      <label className="quote-notes">Referencia del cliente (opcional)
        <input value={reference} onChange={event => setReference(event.target.value)} maxLength={160} disabled={busy}/>
      </label>
      {lines.length === 0 ? <p>Agrega al menos un producto con precio para este cliente.</p> :
        <ul className="customer-list">{lines.map(line => <li className="quote-line" key={line.id}>
          <div><strong>{line.productName}</strong><p>{line.sku} · {money.format(line.unitPrice)} por unidad</p></div>
          <label>Cantidad de {line.sku}
            <input required type="number" value={line.quantity || ''} min={1} max={100000} disabled={busy}
              onChange={event => setLines(lines.map(item => item.id === line.id ?
                { ...item, quantity: Number(event.target.value) } : item))}/>
          </label>
          <strong>{money.format(line.quantity * line.unitPrice)}</strong>
          <button type="button" className="secondary" disabled={busy} aria-label={'Quitar ' + line.productName}
            onClick={() => setLines(lines.filter(item => item.id !== line.id))}>Quitar</button>
        </li>)}</ul>}
      <button type="button" className="secondary" disabled={busy || lines.length >= 100}
        onClick={() => { setPicking(true); setError(''); focusHeading() }}>Agregar producto</button>
      <p className="quote-total">Subtotal {money.format(lines.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0))}</p>
      <div className="customer-actions">
        <button disabled={busy || !lines.length}>{busy ? 'Registrando…' : 'Registrar pedido'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => {
          if ((!lines.length && !reference) || window.confirm('¿Descartar el pedido sin guardar?')) onCancel()
        }}>Cancelar</button>
      </div>
    </form>}
  </>
}
