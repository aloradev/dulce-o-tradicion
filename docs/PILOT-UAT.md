# Prueba de aceptación del piloto

Usa datos sintéticos y una base local nueva para recorrer el proceso con las cuentas de Administración, Compras, Entregas y Auxiliar. Guarda evidencia por caso. La compilación y las pruebas de API complementan la revisión con las personas que van a usar el panel.

## Preparar el entorno local

Abre una terminal nueva de PowerShell 7.2 o posterior en la raíz del repositorio. Usa .NET 10, Node 22.12+ o 24 LTS, y Docker Compose apuntando al motor local. Configura el archivo `.env` según el [README](../README.md#local-database). Usa el mismo valor de `POSTGRES_PASSWORD` cuando se solicite la contraseña local. Al terminar la prueba, cierra esa terminal para descartar sus variables de conexión.

```powershell
docker compose --env-file .env -f infra/docker-compose.yml up -d --wait
if ($LASTEXITCODE) { throw 'No se pudo iniciar PostgreSQL local.' }
$pilotDb = 'dulce_pilot_' + [guid]::NewGuid().ToString('N').Substring(0, 12)
docker compose --env-file .env -f infra/docker-compose.yml exec -T postgres createdb -U dulce $pilotDb
if ($LASTEXITCODE) { throw 'No se pudo crear la base del piloto.' }

$dbPassword = Read-Host 'Contraseña de PostgreSQL local' -MaskInput
$env:ConnectionStrings__Dulce = 'Host=127.0.0.1;Port=5432;Username=dulce;Database=' + $pilotDb +
  ';Password="' + $dbPassword.Replace('"', '""') + '"'
Remove-Variable dbPassword
$env:ASPNETCORE_ENVIRONMENT = 'Development'

dotnet tool restore
if ($LASTEXITCODE) { throw 'No se pudo recuperar dotnet-ef.' }
dotnet ef database update --project src/DulceTradicion.Infrastructure --startup-project apps/api -- --environment Development
if ($LASTEXITCODE) { throw 'No se pudo migrar la base del piloto.' }

Push-Location apps/admin
try {
  npm ci
  if ($LASTEXITCODE) { throw 'No se pudieron instalar las dependencias del panel.' }
  npm run build
  if ($LASTEXITCODE) { throw 'No se pudo compilar el panel.' }
} finally { Pop-Location }

$env:DevAdmin__UserName = 'piloto-admin'
$env:DevAdmin__Password = Read-Host 'Contraseña del administrador de prueba' -MaskInput
try {
  dotnet run --project apps/api --no-launch-profile -- --create-dev-admin
  if ($LASTEXITCODE) { throw 'No se pudo crear el administrador de prueba.' }
} finally { Remove-Item Env:DevAdmin__Password }

dotnet run --project apps/api --no-launch-profile --urls https://localhost:58795
```

Usa un perfil de navegador separado del desarrollo habitual. Abre [estado de la base](https://localhost:58795/health/ready) y confirma HTTP 200. Entra al [panel del piloto](https://localhost:58795/admin/) con el administrador de prueba. En **Accesos del equipo → Nueva cuenta**, crea tres cuentas individuales para Compras, Entregas y Auxiliar. Usa contraseñas de prueba únicas que cumplan las reglas del formulario.

Para obtener el XML de prueba, ejecuta lo siguiente en otra terminal desde el repositorio. Conserva el mismo archivo para probar la importación repetida. Se genera un UUID distinto cada vez que ejecutas el comando. El archivo contiene datos y sellos ficticios para el importador local.

```powershell
./scripts/New-DulcePilotInvoice.ps1
```

## Recorrer el pedido

| Caso | Rol y actividad | Resultado esperado |
| --- | --- | --- |
| UAT-01 Pedido | Administración. Crea el hotel **Hotel Piloto**, RFC `XAXX010101000`, un proveedor, una categoría y el producto `PILOTO-001`. Asigna un precio al hotel de **$150.00 MXN** por unidad. Registra un pedido de **3 unidades** con referencia `OC-PILOTO-001`. | El subtotal del pedido es **$450.00 MXN**. El pedido aparece en el panel y en la búsqueda por referencia. |
| UAT-02 Compra y recepciones | Compras. Registra una compra ligada al pedido por **3 unidades a $70.25 MXN** y asigna las **3** al pedido. Registra una recepción de **2 unidades** y luego otra de **1**. Antes de la segunda, intenta recibir **2** de nuevo y verifica el importe de la recepción parcial en UAT-07. | La compra muestra **$210.75 MXN**. Se rechaza la recepción que excede la cantidad pendiente. Las unidades recibidas se reservan para el pedido hasta cubrir su asignación. |
| UAT-03 Reserva | Administración. Abre el pedido y comprueba la reserva hecha al recibir la compra. | Inventario muestra **3 físicas, 3 reservadas y 0 disponibles**. |
| UAT-04 Entrega e incidencia | Entregas. Registra una incidencia por ausencia del receptor. Luego registra una entrega de **1 unidad** y una segunda de **2**, con el nombre de quien recibe. | La incidencia se conserva en el historial y mantiene **3 físicas y 3 reservadas**. Tras la primera entrega quedan **2 físicas y 2 reservadas**. Tras la segunda, el pendiente llega a cero. El orden sale de los pedidos pendientes del panel. |
| UAT-05 Factura | Administración. En **Facturas del pedido**, importa el XML sintético dos veces. Descarga el XML vinculado. | Hay una sola factura de **$522.00 MXN** para ese UUID. El XML original se puede descargar y el saldo por cobrar coincide con la factura. |
| UAT-06 Cobranza | Administración. En **Cuentas por cobrar**, busca **Hotel Piloto** y abre **Ver cobros**. Registra **$100.25 MXN** con la fecha de hoy. Intenta registrar **$421.76 MXN** y después registra **$421.75 MXN**. Usa **Volver a cuentas por cobrar**. | El saldo parcial es **$421.75 MXN**. Se rechaza el exceso y se mantiene la captura para corregirla. Con saldo de **$0.00 MXN**, el detalle conserva los dos cobros. Al volver se mantienen la búsqueda y el filtro. La factura aparece en **Sin saldo pendiente**. |
| UAT-07 Resumen financiero | Administración. Revisa el pedido antes y después de las recepciones y los cobros. | Conserva el subtotal de **$450.00 MXN**, la compra de **$210.75 MXN** y la facturación de **$522.00 MXN**. Con dos unidades recibidas se muestran **$140.50 MXN** recibidos y **$70.25 MXN** por recibir. Con ambas recepciones, el costo por recibir llega a cero. |
| UAT-08 Permisos y sesión | Compras, Entregas y Auxiliar. Intenta abrir `/api/dashboard` y `/api/receivables` con cada cuenta. Revisa el menú de Entregas y la pantalla de Auxiliar. Abre dos pestañas del mismo perfil, cierra sesión en una y revisa ambas. | Las rutas financieras devuelven **403** para esos roles. Entregas puede registrar la entrega y no ve precios ni costos. Auxiliar puede usar **Mi cuenta**. Las dos pestañas vuelven al acceso y `/api/auth/me` devuelve **401** después de cerrar sesión. |
| UAT-09 Compra con excedente | Con un producto de prueba sin existencias, registra un pedido por **100 unidades**. Compra **500**, asigna **100** al pedido y recibe las **500**. Después completa la entrega de **100**. | Tras recibir hay **500 físicas, 100 reservadas y 400 disponibles**. Tras entregar, quedan **400 físicas y disponibles** y el pedido aparece como entregado. |
| UAT-10 Compra para almacén y entrega desde stock | Registra y recibe una compra con **Comprar para almacén**, sin pedido asociado. Crea un pedido para ese producto, deja las reservas sin cambios y registra la entrega desde stock libre. | El pedido se entrega cuando alcanza el stock libre. Se respetan las reservas de otros pedidos. |

## Registrar la evidencia

Repite los flujos de captura con teclado y revisa el panel en móvil o a 320 px CSS. Registra foco, etiquetas, estados y lectura con lector de pantalla según la [revisión interna de UX/UI](UX-UI-QUALITY.md). La aprobación es por flujo y versión.

| Caso | Versión o commit | Rol y navegador | Resultado | Evidencia o hallazgo |
| --- | --- | --- | --- | --- |
| UAT-01 a UAT-08 | | | Pendiente | |

Antes del piloto con datos reales, completa el [simulacro de recuperación](BACKUP-RESTORE.md) y revisa con el equipo los hallazgos de permisos, importes y movimientos de inventario.
