export interface Session {
  id: string
  name: string
  roles: string[]
}

export async function readSession(): Promise<Session | null> {
  const response = await fetch('/api/auth/me', { cache: 'no-store' })
  if (response.status === 401) return null
  if (!response.ok) throw new Error('No se pudo consultar la sesión.')
  return response.json()
}

export async function readCsrfToken(): Promise<string> {
  const csrf = await fetch('/api/auth/csrf', { cache: 'no-store' })
  if (!csrf.ok) throw new Error('No se pudo preparar la solicitud. Intenta de nuevo.')
  const { token } = await csrf.json()
  return token
}

export async function changeSession(action: 'login' | 'logout', credentials?: { userName: string; password: string }) {
  const token = await readCsrfToken()
  const response = await fetch('/api/auth/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token },
    body: JSON.stringify(credentials),
  })
  if (action === 'logout' && response.status === 401) return
  if (response.status === 401) throw new Error('Revisa tu usuario y contraseña.')
  if (response.status === 429) throw new Error('Se alcanzó el límite de intentos. Espera un minuto.')
  if (!response.ok) throw new Error('No se pudo completar la solicitud. Intenta de nuevo.')
}
