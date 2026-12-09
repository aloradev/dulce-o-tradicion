export async function describeServerFailure(response: Response, fallback: string) {
  const mediaType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  const problem: { code?: string; traceId?: string } | null =
    mediaType === 'application/json' || mediaType?.endsWith('+json') ? await response.json().catch(() => null) : null

  const message = problem?.code === 'database_schema' ? 'El esquema de la base de datos no coincide con esta versión del sistema.' :
    problem?.code === 'database_connection' ? 'El servidor no pudo conectarse con la base de datos.' : fallback
  const reference = typeof problem?.traceId === 'string' && problem.traceId.length <= 128 ? ' Referencia ' + problem.traceId + '.' : ''
  return message + ' HTTP ' + response.status + '.' + reference
}
