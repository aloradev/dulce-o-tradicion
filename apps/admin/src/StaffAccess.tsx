import { useEffect, useRef, useState, type FormEvent } from 'react'
import { readCsrfToken } from './session'
import { useFormDraft } from './draftGuard'

export const roleNames: Record<string, string> = {
  Admin: 'Administración', Assistant: 'Auxiliar', Purchasing: 'Compras', Delivery: 'Entregas',
}

type Staff = { id: string; userName: string; role: string }

async function saveAccess(path: string, data: Record<string, FormDataEntryValue | null>, conflict: string) {
  const token = await readCsrfToken()
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
    body: JSON.stringify(data),
  })
  if (response.ok) return response
  if (response.status === 409) throw new Error(conflict)
  if (response.status === 401) throw new Error('Tu sesión expiró. Vuelve a iniciar sesión.')
  if (response.status === 429) throw new Error('Espera un minuto antes de volver a intentarlo.')
  if (response.status === 400 && response.headers.get('Content-Type')?.includes('json')) {
    const problem: { errors?: Record<string, string[]> } = await response.json()
    if (problem.errors) throw new Error(Object.values(problem.errors).flat().join(' '))
  }
  throw new Error('No se pudo completar la solicitud.')
}

function message(cause: unknown) {
  return cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'Revisa tu conexión.'
}

export function StaffAccess() {
  const [accounts, setAccounts] = useState<Staff[]>()
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const newAccountButton = useRef<HTMLButtonElement>(null)
  const [created, setCreated] = useState(false)
  const [revision, setRevision] = useState(0)
  const draft = useFormDraft()

  function closeForm() {
    draft.reset()
    setAdding(false)
    setError('')
    requestAnimationFrame(() => newAccountButton.current?.focus())
  }

  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/staff', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error()
        const staff: Staff[] = await response.json()
        if (!controller.signal.aborted) setAccounts(staff)
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('No se pudieron consultar las cuentas.')
      })
    return () => controller.abort()
  }, [revision])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !accounts) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      const response = await saveAccess('/api/staff', {
        userName: fields.get('userName'), role: fields.get('role'), password: fields.get('password'),
      }, 'Ese nombre de usuario ya está en uso.')
      const added: Staff = await response.json()
      setAccounts([...accounts, added].sort((a, b) => a.userName.localeCompare(b.userName)))
      setCreated(true)
      closeForm()
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }

  return <section className="customer-panel" aria-labelledby="staff-title">
    <h1 id="staff-title" tabIndex={-1}>Accesos del equipo</h1>
    {created && <p role="status">Cuenta creada.</p>}
    {error && <p role="alert">{error}</p>}
    {!accounts && !error && <p role="status">Cargando cuentas…</p>}
    {!accounts && error && <button className="mobile-full" onClick={() => {
      setError('')
      setRevision(previous => previous + 1)
    }}>Reintentar consulta</button>}
    {accounts && (adding ? <form className="customer-form" onSubmit={create} onChange={draft.markChanged}>
      <h2 className="catalog-form-title">Nueva cuenta</h2>
      <label>Usuario<input name="userName" autoFocus autoComplete="off" required maxLength={256}/></label>
      <label>Rol<select className="role-select" name="role" defaultValue="" required>
        <option value="" disabled>Selecciona un rol</option>
        {Object.entries(roleNames).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
      </select></label>
      <label>Contraseña inicial<input name="password" type="password" autoComplete="new-password" aria-describedby="initial-password-rules" required minLength={12} maxLength={1024}/></label>
      <p id="initial-password-rules">Usa al menos 12 caracteres, con mayúsculas, minúsculas, un número y un símbolo.</p>
      <div className="customer-actions mobile-stack">
        <button disabled={busy}>{busy ? 'Creando…' : 'Crear cuenta'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={closeForm}>Cancelar</button>
      </div>
    </form> : <>
      <button className="mobile-full" ref={newAccountButton} onClick={() => { setAdding(true); setCreated(false) }}>Nueva cuenta</button>
      {accounts.length ? <ul className="customer-list staff-list">{accounts.map(account => <li key={account.id}>
        <strong>{account.userName}</strong><span className="directory-status">{roleNames[account.role] ?? account.role}</span>
      </li>)}</ul> : <p role="status">Aún no hay cuentas registradas.</p>}
    </>)}
  </section>
}

export function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const changeButton = useRef<HTMLButtonElement>(null)
  const draft = useFormDraft()

  function closeForm() {
    draft.reset()
    setOpen(false)
    setError('')
    requestAnimationFrame(() => changeButton.current?.focus())
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    if (fields.get('newPassword') !== fields.get('confirmPassword')) {
      setError('Las contraseñas nuevas deben coincidir.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await saveAccess('/api/auth/password', {
        currentPassword: fields.get('currentPassword'), newPassword: fields.get('newPassword'),
      }, 'La cuenta cambió. Vuelve a intentarlo.')
      setSaved(true)
      closeForm()
    } catch (cause) { setError(message(cause)) }
    finally { setBusy(false) }
  }

  return <section className="password-settings" aria-label="Contraseña de la cuenta">
    {saved && <p role="status">Contraseña actualizada.</p>}
    {open ? <form className="customer-form password-form" onSubmit={save} onChange={draft.markChanged}>
      <label>Contraseña actual<input name="currentPassword" autoFocus type="password" autoComplete="current-password" required maxLength={1024}/></label>
      <label>Nueva contraseña<input name="newPassword" type="password" autoComplete="new-password" aria-describedby="new-password-rules" required minLength={12} maxLength={1024}/></label>
      <p id="new-password-rules">Usa al menos 12 caracteres, con mayúsculas, minúsculas, un número y un símbolo.</p>
      <label>Confirma la nueva contraseña<input name="confirmPassword" type="password" autoComplete="new-password" required minLength={12} maxLength={1024}/></label>
      {error && <p role="alert">{error}</p>}
      <div className="customer-actions mobile-stack">
        <button disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</button>
        <button type="button" className="secondary" disabled={busy} onClick={closeForm}>Cancelar</button>
      </div>
    </form> : <button ref={changeButton} type="button" className="secondary mobile-full" onClick={() => { setOpen(true); setSaved(false) }}>Cambiar contraseña</button>}
  </section>
}
