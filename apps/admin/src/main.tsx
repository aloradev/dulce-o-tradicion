import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { changeSession, readSession, type Session } from './session'
import { BusinessDirectory } from './BusinessDirectory'
import { ProductCatalog } from './ProductCatalog'
import { ClientPrices } from './ClientPrices'
import { Quotes } from './Quotes'
import { SalesOrders } from './SalesOrders'
import { Receivables } from './Receivables'
import { Dashboard } from './Dashboard'
import { Purchases } from './Purchases'
import { Inventory } from './Inventory'
import { ChangePassword, StaffAccess, roleNames } from './StaffAccess'
import './style.css'

type Section = 'dashboard' | 'customers' | 'suppliers' | 'catalog' | 'prices' | 'quotes' | 'orders' | 'deliveries' | 'receivables' | 'purchases' | 'inventory' | 'staff' | 'account'
const navigation: { id: Section; label: string }[] = [
  { id: 'dashboard', label: 'Panel operativo' },
  { id: 'customers', label: 'Clientes y hoteles' },
  { id: 'suppliers', label: 'Proveedores' },
  { id: 'catalog', label: 'Productos y categorías' },
  { id: 'prices', label: 'Precios por cliente' },
  { id: 'quotes', label: 'Cotizaciones' },
  { id: 'orders', label: 'Pedidos de clientes' },
  { id: 'receivables', label: 'Cuentas por cobrar' },
  { id: 'deliveries', label: 'Entregas' },
  { id: 'purchases', label: 'Compras a proveedores' },
  { id: 'inventory', label: 'Inventario' },
  { id: 'staff', label: 'Accesos del equipo' },
  { id: 'account', label: 'Mi cuenta' },
]

function Brand() {
  return <div className="identity">
    <img src={`${import.meta.env.BASE_URL}brand/icon-192.png`} alt="" width="42" height="42" />
    <span>Dulce o Tradición</span>
  </div>
}

function App() {
  const [session, setSession] = useState<Session | null>()
  const [section, setSection] = useState<Section>('dashboard')
  const [linkedOrder, setLinkedOrder] = useState<string | null>(null)
  const [linkedPurchase, setLinkedPurchase] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [userName, setUserName] = useState('')
  const [password, setPassword] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [sectionsOpen, setSectionsOpen] = useState(false)
  const sectionsToggle = useRef<HTMLButtonElement>(null)
  const main = useRef<HTMLElement>(null)
  const sessionChannel = useRef<BroadcastChannel | null>(null)
  const sessionVersion = useRef(0)

  const clearSession = useCallback(() => {
    sessionVersion.current++
    setUserName('')
    setPassword('')
    setVisible(false)
    setSignedOut(true)
    setSectionsOpen(false)
    setSection('dashboard')
    setLinkedOrder(null)
    setLinkedPurchase(null)
    setError('')
    setSession(null)
    requestAnimationFrame(() => main.current?.focus())
  }, [])

  const refresh = useCallback(async () => {
    const version = ++sessionVersion.current
    setError('')
    try {
      const current = await readSession()
      if (version !== sessionVersion.current) return
      setSession(current)
    } catch {
      if (version !== sessionVersion.current) return
      setSession(undefined)
      setError('No se pudo consultar la sesión. Revisa tu conexión.')
    }
  }, [])

  useEffect(() => {
    void refresh()
    function restore(event: PageTransitionEvent) {
      if (event.persisted) void refresh()
    }
    window.addEventListener('pageshow', restore)
    return () => window.removeEventListener('pageshow', restore)
  }, [refresh])

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return
    const channel = new BroadcastChannel('dulce-admin-session')
    sessionChannel.current = channel
    channel.onmessage = event => {
      if (event.data === 'signed-out') clearSession()
    }
    return () => {
      sessionChannel.current = null
      channel.close()
    }
  }, [clearSession])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setSignedOut(false)
    setError('')
    const version = ++sessionVersion.current
    try {
      await changeSession('login', { userName: userName.trim(), password })
      const current = await readSession()
      if (version !== sessionVersion.current) return
      if (!current) throw new Error('No se pudo conservar la sesión. Abre el panel mediante HTTPS.')
      setUserName('')
      setPassword('')
      setVisible(false)
      setSectionsOpen(false)
      setSection(current.roles.includes('Admin') ? 'dashboard' :
        current.roles.includes('Purchasing') ? 'suppliers' : current.roles.includes('Delivery') ? 'deliveries' : 'account')
      setSession(current)
      requestAnimationFrame(() => main.current?.focus())
    } catch (cause) {
      if (version !== sessionVersion.current) return
      setError(cause instanceof TypeError ? 'No hay conexión con el servidor.' :
        cause instanceof Error ? cause.message : 'Intenta de nuevo.')
    } finally { setBusy(false) }
  }

  async function logout() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await changeSession('logout')
      clearSession()
      sessionChannel.current?.postMessage('signed-out')
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar el cierre de sesión. Revisa tu conexión e intenta de nuevo.')
    } finally { setBusy(false) }
  }

  const administrator = session?.roles.includes('Admin')
  const purchasing = session?.roles.includes('Purchasing')
  const delivery = session?.roles.includes('Delivery')
  const allowedNavigation = navigation.filter(item => administrator || item.id === 'account' || (delivery && item.id === 'deliveries') ||
    (purchasing && (item.id === 'suppliers' || item.id === 'catalog' || item.id === 'purchases' || item.id === 'inventory')))
  const activeSection = allowedNavigation.some(item => item.id === section) ? section :
    purchasing ? 'suppliers' : delivery ? 'deliveries' : 'account'
  const role = session?.roles.map(value => roleNames[value] ?? value).join(', ')

  function openOrder(id: string) {
    setLinkedOrder(id)
    setSection('orders')
    requestAnimationFrame(() => main.current?.querySelector('h1')?.focus())
  }

  return <>
    <a className="skip-link" href="#main-content">Ir al contenido principal</a>
    {session ? <div className="workspace">
      <aside className="sidebar" onKeyDown={event => {
        if (event.key !== 'Escape' || !sectionsOpen) return
        setSectionsOpen(false)
        sectionsToggle.current?.focus()
      }}>
        <Brand />
        <button className="sections-toggle" type="button" ref={sectionsToggle}
          aria-expanded={sectionsOpen} aria-controls="workspace-sections"
          onClick={() => setSectionsOpen(open => !open)}>
          <span>Secciones</span>
          <strong>{allowedNavigation.find(item => item.id === activeSection)?.label}</strong>
        </button>
        <nav id="workspace-sections" aria-label="Secciones del panel">
          {allowedNavigation.map(item =>
            <button key={item.id} type="button" aria-current={activeSection === item.id ? 'page' : undefined}
              onClick={() => {
                if (item.id !== section) {
                  setLinkedOrder(null)
                  setLinkedPurchase(null)
                }
                setSection(item.id)
                setSectionsOpen(false)
                requestAnimationFrame(() => {
                  const target = main.current?.querySelector<HTMLElement>('h1[tabindex]') ?? main.current
                  target?.focus()
                })
              }}>{item.label}</button>
          )}
        </nav>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <div className="profile-summary"><strong>{session.name}</strong><span>{role}</span></div>
          <button className="secondary" type="button" disabled={busy} onClick={() => void logout()}>
            {busy ? 'Cerrando sesión…' : 'Cerrar sesión'}
          </button>
        </header>
        <main id="main-content" ref={main} tabIndex={-1} className="workspace-content">
          {error && <p role="alert">{error}</p>}
          {(activeSection === 'customers' || activeSection === 'suppliers') &&
            <BusinessDirectory key={activeSection} kind={activeSection} onExpired={refresh} />}
          {activeSection === 'staff' && <StaffAccess />}
          {activeSection === 'catalog' && <ProductCatalog onExpired={refresh} />}
          {activeSection === 'prices' && <ClientPrices onExpired={refresh} />}
          {activeSection === 'dashboard' && <Dashboard onExpired={refresh} onOrder={openOrder} onReceivables={() => {
            setSection('receivables')
            requestAnimationFrame(() => main.current?.querySelector('h1')?.focus())
          }}/>}
          {activeSection === 'quotes' && <Quotes onExpired={refresh} onOrder={openOrder} />}
          {activeSection === 'orders' && <SalesOrders initialId={linkedOrder} onExpired={refresh} />}
          {activeSection === 'receivables' && <Receivables onExpired={refresh} onOrder={openOrder}/>}
          {activeSection === 'deliveries' && <SalesOrders initialId={null} onExpired={refresh} deliveryOnly />}
          {activeSection === 'purchases' && <Purchases initialId={linkedPurchase} onExpired={refresh} />}
          {activeSection === 'inventory' && <Inventory canCount={!!administrator} onExpired={refresh} onPurchase={id => {
            setLinkedPurchase(id)
            setSection('purchases')
            requestAnimationFrame(() => main.current?.querySelector('h1')?.focus())
          }}/>}
          {activeSection === 'account' && <section className="customer-panel" aria-labelledby="account-title">
            <h1 id="account-title" tabIndex={-1}>Mi cuenta</h1>
            <dl className="account-details account-profile">
              <div><dt>Usuario</dt><dd>{session.name}</dd></div>
              <div><dt>Rol</dt><dd>{role}</dd></div>
            </dl>
            <ChangePassword key={session.id} />
          </section>}
        </main>
      </div>
    </div> : <div className="sign-in">
      <div className="sign-in-brand">
        <img className="sign-in-logo" src={`${import.meta.env.BASE_URL}brand/dulce-o-tradicion.webp`}
          alt="Dulce o Tradición" width="2048" height="1765" />
      </div>
      <main id="main-content" ref={main} tabIndex={-1} className="sign-in-main">
        <section className="sign-in-card" aria-labelledby="login-title">
          <h1 id="login-title">{session === undefined ? 'Panel de trabajo' : 'Iniciar sesión'}</h1>
          {signedOut && <p role="status">Sesión cerrada.</p>}
          {session === undefined ? (error ?
            <><p role="alert">{error}</p><button type="button" onClick={refresh}>Reintentar</button></> :
            <p role="status">Consultando tu sesión…</p>) :
            <form className="login-form" onSubmit={login} autoComplete={signedOut ? 'off' : undefined}>
              <label htmlFor="username">Usuario</label>
              <input id="username" name="username" value={userName} onChange={event => setUserName(event.target.value)}
                autoComplete={signedOut ? 'off' : 'username'} required maxLength={256} autoCapitalize="none" spellCheck={false}/>
              <label htmlFor="password">Contraseña</label>
              <div className="password">
                <input id="password" name="password" type={visible ? 'text' : 'password'} value={password}
                  onChange={event => setPassword(event.target.value)} autoComplete={signedOut ? 'off' : 'current-password'} required maxLength={1024}/>
                <button className="reveal" type="button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-controls="password" onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
              </div>
              {error && <p role="alert">{error}</p>}
              <button className="primary" disabled={busy}>{busy ? 'Entrando…' : 'Entrar al panel'}</button>
            </form>}
        </section>
      </main>
    </div>}
  </>
}

createRoot(document.getElementById('root')!).render(<App />)
