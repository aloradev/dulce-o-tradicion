import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { changeSession, readSession, type Session } from './session'
import './style.css'
import { Customers } from './Customers'

import { ChangePassword, StaffAccess, roleNames } from './StaffAccess'

function App() {
  const [session, setSession] = useState<Session | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [section, setSection] = useState<'customers' | 'staff'>('customers')
  const accountHeading = useRef<HTMLHeadingElement>(null)

  const refresh = useCallback(async () => {
    setError('')
    try { setSession(await readSession()) }
    catch { setSession(undefined); setError('No se pudo consultar la sesión. Revisa tu conexión.') }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const data = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      if (session) {
        await changeSession('logout')
        setSession(null)
        setSection('customers')
      } else {
        await changeSession('login', { userName: String(data.get('username')), password: String(data.get('password')) })
        setVisible(false)
        const current = await readSession()
        if (!current) throw new Error('No se pudo conservar la sesión. Abre el panel mediante HTTPS.')
        setSession(current)
      }
      requestAnimationFrame(() => accountHeading.current?.focus())
    } catch (cause) {
      setError(cause instanceof TypeError ? 'No hay conexión con el servidor.' :
        cause instanceof Error ? cause.message : 'Intenta de nuevo.')
    } finally { setBusy(false) }
  }

  return <div className="layout">
    <a className="skip-link" href="#main-content">Ir al contenido principal</a>
    <aside className="brand" aria-label="Dulce o Tradición">
      <div className="tile" aria-hidden="true" />
      <div className="wordmark">Dulce <i>o</i><br/>Tradición<span>.</span></div>
      <div className="brandfoot">Administración</div>
    </aside>
    <main id="main-content" tabIndex={-1} className={session?.roles.includes('Admin') ? 'admin-content' : 'flex items-center justify-center'}>
      <section className="card" aria-labelledby="title">
        <h1 id="title" ref={accountHeading} tabIndex={-1}>{session === undefined ? 'Abriendo el panel' : session ? 'Mi cuenta' : 'Iniciar sesión'}</h1>
        {session === undefined ? <>
          {error ? <><p role="alert">{error}</p><button onClick={refresh}>Reintentar</button></> : <p role="status">Consultando tu sesión…</p>}
        </> : <form onSubmit={submit} key={session?.id ?? 'login'}>
          {session ? <dl>
            <dt>Usuario</dt><dd>{session.name}</dd>
            <dt>Rol</dt><dd>{session.roles.map(role => roleNames[role] ?? role).join(', ')}</dd>
          </dl> : <>
            <label htmlFor="username">Usuario</label>
            <input id="username" name="username" autoComplete="username" required maxLength={256} autoCapitalize="none" spellCheck={false}/>
            <label htmlFor="password">Contraseña</label>
            <div className="password"><input id="password" name="password" type={visible ? 'text' : 'password'} autoComplete="current-password" required maxLength={1024}/>
              <button className="reveal" type="button" aria-label={visible ? 'Ocultar contraseña' : 'Mostrar contraseña'} aria-controls="password" onClick={() => setVisible(!visible)}>{visible ? 'Ocultar' : 'Mostrar'}</button>
            </div>
          </>}
          {error && <p role="alert">{error}</p>}
          <button className="primary" disabled={busy}>{busy ? 'Un momento…' : session ? 'Cerrar sesión' : 'Entrar al panel'}</button>
        </form>}
        {session && <ChangePassword key={session.id} />}
      </section>
      {session?.roles.includes('Admin') && <>
        <nav className="customer-actions admin-navigation" aria-label="Secciones del panel">
          <button type="button" aria-pressed={section === 'customers'} onClick={() => setSection('customers')}>Clientes y hoteles</button>
          <button type="button" aria-pressed={section === 'staff'} onClick={() => setSection('staff')}>Accesos</button>
        </nav>
        {section === 'staff' ? <StaffAccess /> : <Customers onExpired={refresh} />}
      </>}
    </main>
  </div>
}

createRoot(document.getElementById('root')!).render(<App />)
