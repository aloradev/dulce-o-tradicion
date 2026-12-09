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
import { navigation, type Section } from './navigation'
import { DraftGuard } from './draftGuard'
import './style.css'

function Brand() {
  return <div className="identity">
    <img src={`${import.meta.env.BASE_URL}brand/icon-192.png`} alt="" width="42" height="42" />
    <span>Dulce o Tradición</span>
  </div>
}

function Avatar({ name }: { name: string }) {
  const parts = name.trim().split(/[\s._@-]+/u).filter(Boolean)
  const initials = parts.slice(0, 2).map(part => Array.from(part)[0]).join('').toLocaleUpperCase('es-MX')
  return <span className="profile-avatar" aria-hidden="true">{initials || '?'}</span>
}

function App() {
  const [session, setSession] = useState<Session | null>()
  const [section, setSection] = useState<Section>('dashboard')
  const [linkedOrder, setLinkedOrder] = useState<string | null>(null)
  const [linkedPurchase, setLinkedPurchase] = useState<string | null>(null)
  const [linkedInvoice, setLinkedInvoice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [userName, setUserName] = useState('')
  const [password, setPassword] = useState('')
  const [signedOut, setSignedOut] = useState(false)
  const [logoutError, setLogoutError] = useState('')
  const [sectionsOpen, setSectionsOpen] = useState(false)
  const sectionsToggle = useRef<HTMLButtonElement>(null)
  const main = useRef<HTMLElement>(null)
  const sessionChannel = useRef<BroadcastChannel | null>(null)
  const sessionVersion = useRef(0)
  const profile = useRef<HTMLDetailsElement>(null)
  const profileToggle = useRef<HTMLElement>(null)
  const logoutDialog = useRef<HTMLDialogElement>(null)
  const logoutCancel = useRef<HTMLButtonElement>(null)
  const logoutTrigger = useRef<HTMLElement | null>(null)
  const drafts = useRef(new Set<symbol>())
  const unloadDrafts = useRef(new Set<symbol>())
  const [logoutHasDrafts, setLogoutHasDrafts] = useState(false)

  const registerDraft = useCallback((warnOnUnload: boolean) => {
    const key = Symbol()
    const pending = drafts.current
    const unloadPending = unloadDrafts.current
    if (warnOnUnload) {
      if (!unloadPending.size) window.addEventListener('beforeunload', warnBeforeUnload)
      unloadPending.add(key)
    }
    pending.add(key)
    return () => {
      pending.delete(key)
      if (unloadPending.delete(key) && !unloadPending.size) window.removeEventListener('beforeunload', warnBeforeUnload)
    }
  }, [])
  function confirmDiscard() {
    return !drafts.current.size || window.confirm('Hay cambios sin guardar. ¿Descartarlos y continuar?')
  }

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
    setLinkedInvoice('')
    setError('')
    setLogoutError('')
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
    setLogoutError('')
    try {
      await changeSession('logout')
      clearSession()
      sessionChannel.current?.postMessage('signed-out')
    } catch (cause) {
      setLogoutError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message :
        'No se pudo confirmar el cierre de sesión. Revisa tu conexión e intenta de nuevo.')
    } finally { setBusy(false) }
  }

  const administrator = session?.roles.includes('Admin')
  const purchasing = session?.roles.includes('Purchasing')
  const delivery = session?.roles.includes('Delivery')
  const allowedGroups = navigation.map(group => ({
    ...group,
    items: group.items.filter(item => administrator || item.id === 'account' || (delivery && item.id === 'deliveries') ||
      (purchasing && (item.id === 'suppliers' || item.id === 'catalog' || item.id === 'purchases' || item.id === 'inventory'))),
  })).filter(group => group.items.length > 0)
  const allowedNavigation = allowedGroups.flatMap(group => group.items)
  const activeSection = allowedNavigation.some(item => item.id === section) ? section :
    purchasing ? 'suppliers' : delivery ? 'deliveries' : 'account'
  const sectionLabel = allowedNavigation.find(item => item.id === activeSection)?.label
  const role = session?.roles.map(value => roleNames[value] ?? value).join(', ')

  function closeProfile() {
    if (profile.current) profile.current.open = false
  }

  function openAccount() {
    if (navigate('account')) closeProfile()
  }

  function confirmLogout(trigger: HTMLElement | null) {
    closeProfile()
    logoutTrigger.current = trigger
    setLogoutError('')
    setLogoutHasDrafts(drafts.current.size > 0)
    logoutDialog.current?.showModal()
    logoutCancel.current?.focus()
  }

  function navigate(next: Section, link?: string) {
    if (next !== activeSection || link) {
      if (!confirmDiscard()) return false
      setLinkedOrder(next === 'orders' ? link ?? null : null)
      setLinkedPurchase(next === 'purchases' ? link ?? null : null)
      setLinkedInvoice(next === 'receivables' ? link ?? '' : '')
      setSection(next)
    }
    setSectionsOpen(false)
    requestAnimationFrame(() => {
      const target = main.current?.querySelector<HTMLElement>('h1[tabindex]') ?? main.current
      target?.focus()
    })
    return true
  }

  function openOrder(id: string) { navigate('orders', id) }

  return <DraftGuard.Provider value={{ register: registerDraft, confirmDiscard }}>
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
          <strong>{sectionLabel}</strong>
        </button>
        <nav id="workspace-sections" aria-label="Secciones del panel">
          {allowedGroups.map(group =>
            <div className="navigation-group" key={group.id}>
              <p className="navigation-label" id={'navigation-' + group.id}>{group.label}</p>
              <ul aria-labelledby={'navigation-' + group.id}>
                {group.items.map(item => <li key={item.id}>
                  <button type="button" aria-current={activeSection === item.id ? 'page' : undefined}
                    onClick={() => navigate(item.id)}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                      <path d={item.icon}/>
                    </svg>
                    <span>{item.label}</span>
                  </button>
                </li>)}
              </ul>
            </div>
          )}
        </nav>
      </aside>
      <div className="workspace-body">
        <header className="workspace-header">
          <details className="profile-menu" ref={profile}
            onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closeProfile() }}
            onKeyDown={event => {
              if (event.key !== 'Escape' || !event.currentTarget.open) return
              event.preventDefault()
              closeProfile()
              profileToggle.current?.focus()
            }}>
            <summary className="profile-trigger" ref={profileToggle}>
              <Avatar name={session.name}/>
              <span className="profile-summary"><strong>{session.name}</strong><span>{role}</span></span>
            </summary>
            <div className="profile-options">
              <button type="button" onClick={openAccount}>Mi cuenta</button>
              <button className="profile-logout" type="button" onClick={() => confirmLogout(profileToggle.current)}>Cerrar sesión</button>
            </div>
          </details>
        </header>
        <main id="main-content" ref={main} tabIndex={-1} className="workspace-content">
          {error && <p role="alert">{error}</p>}
          {(activeSection === 'customers' || activeSection === 'suppliers') &&
            <BusinessDirectory key={activeSection} kind={activeSection} onExpired={refresh} />}
          {activeSection === 'staff' && <StaffAccess />}
          {activeSection === 'catalog' && <ProductCatalog onExpired={refresh} />}
          {activeSection === 'prices' && <ClientPrices onExpired={refresh} />}
          {activeSection === 'dashboard' && <Dashboard onExpired={refresh} onOrder={openOrder} onReceivables={() => navigate('receivables')}/>}
          {activeSection === 'quotes' && <Quotes onExpired={refresh} onOrder={openOrder} />}
          {activeSection === 'orders' && <SalesOrders initialId={linkedOrder} onExpired={refresh}
            onReceivable={fiscalId => navigate('receivables', fiscalId)} />}
          {activeSection === 'receivables' && <Receivables initialInvoice={linkedInvoice} onExpired={refresh} onOrder={openOrder}/>}
          {activeSection === 'deliveries' && <SalesOrders initialId={null} onExpired={refresh} deliveryOnly />}
          {activeSection === 'purchases' && <Purchases initialId={linkedPurchase} onExpired={refresh} />}
          {activeSection === 'inventory' && <Inventory canCount={!!administrator} onExpired={refresh}
            onPurchase={id => navigate('purchases', id)}/>}
          {activeSection === 'account' && <section className="account-page" aria-labelledby="account-title">
            <h1 id="account-title" tabIndex={-1}>Mi cuenta</h1>
            <div className="account-grid">
              <section className="customer-panel account-card" aria-labelledby="personal-title">
                <h2 className="catalog-form-title" id="personal-title">Perfil</h2>
                <div className="account-identity">
                  <Avatar name={session.name}/>
                  <dl><div><dt>Usuario</dt><dd>{session.name}</dd></div><div><dt>Rol</dt><dd>{role}</dd></div></dl>
                </div>
              </section>
              <section className="customer-panel account-card" aria-labelledby="security-title">
                <h2 className="catalog-form-title" id="security-title">Seguridad</h2>
                <ChangePassword key={session.id} />
              </section>
              <section className="customer-panel account-card account-session" aria-labelledby="session-title">
                <div>
                  <h2 className="catalog-form-title" id="session-title">Sesión actual</h2>
                  <p>Saldrás del panel en las pestañas de este navegador.</p>
                </div>
                <button className="session-end" type="button" onClick={event => confirmLogout(event.currentTarget)}>Cerrar sesión</button>
              </section>
            </div>
          </section>}
        </main>
      </div>
      <dialog className="logout-dialog" ref={logoutDialog} aria-labelledby="logout-title" aria-describedby="logout-description"
        onCancel={event => { if (busy) event.preventDefault() }}
        onClose={() => logoutTrigger.current?.focus()}>
        <h2 id="logout-title">Cerrar sesión</h2>
        <p id="logout-description">{logoutHasDrafts ?
          'Si cierras sesión, perderás los cambios sin guardar.' : 'Volverás a la pantalla de acceso.'}</p>
        {logoutError && <p role="alert">{logoutError}</p>}
        {busy && <p role="status">Cerrando sesión…</p>}
        <div className="logout-actions">
          <button className="secondary" type="button" ref={logoutCancel} disabled={busy}
            onClick={() => logoutDialog.current?.close()}>Seguir en el panel</button>
          <button className="session-end" type="button" disabled={busy} onClick={() => void logout()}>Cerrar sesión</button>
        </div>
      </dialog>
    </div> : <div className="sign-in">
      <div className="sign-in-brand">
        <img className="sign-in-logo" src={`${import.meta.env.BASE_URL}brand/dulce-o-tradicion.webp`}
          alt="Dulce o Tradición" width="2048" height="1765" />
      </div>
      <main id="main-content" ref={main} tabIndex={-1} className="sign-in-main">
        <section className="sign-in-card" aria-labelledby="login-title">
          <h1 id="login-title">{session === undefined ? 'Panel de trabajo' : 'Iniciar sesión'}</h1>
          {signedOut && <p className="sign-out-status" role="status">Sesión cerrada correctamente.</p>}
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
  </DraftGuard.Provider>
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  event.preventDefault()
  event.returnValue = true
}

createRoot(document.getElementById('root')!).render(<App />)
