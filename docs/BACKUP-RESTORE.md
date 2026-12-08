# Respaldo y recuperación para el piloto

Usa PowerShell 7.2 o posterior y las herramientas `pg_dump`, `pg_restore` y `psql` en el PATH. Usa un cliente de la misma versión mayor que PostgreSQL de origen y una instancia local de esa versión para la prueba. Ejecuta los comandos desde la raíz del repositorio.

## Configurar la conexión de respaldo

En un directorio privado fuera del repositorio, crea un archivo de servicios de PostgreSQL. Para un origen local puedes usar estos valores. Para Neon, sustituye el host, la base y el usuario por los de la conexión directa del proyecto y agrega `sslmode=require`.

```ini
[dulce_pilot]
host=127.0.0.1
port=5432
dbname=dulce
user=dulce
```

Configura `PGSERVICEFILE` con la ruta de ese archivo y `PGPASSFILE` con la ruta de tu archivo privado de contraseñas. Usa este formato de PostgreSQL para las credenciales. Agrega entradas distintas para el origen y la instancia de prueba cuando corresponda. La conexión de prueba necesita una entrada para la base de mantenimiento `postgres` y para las bases de prueba que se creen en ese servidor. En Linux o macOS, limita los permisos del archivo de contraseñas a `0600`.

```text
host:puerto:base:usuario:contraseña
```

Guarda el respaldo y su checksum juntos en almacenamiento cifrado y restringido, con una copia fuera del equipo que ejecuta la aplicación. El respaldo puede contener datos de clientes y XML de facturas. Consulta el formato del [archivo de servicios](https://www.postgresql.org/docs/17/libpq-pgservice.html) y del [archivo de contraseñas](https://www.postgresql.org/docs/17/libpq-pgpass.html).

## Crear un respaldo

Usa una carpeta existente fuera del repositorio.

```powershell
$backup = ./scripts/Backup-DulceDatabase.ps1 -SourceService dulce_pilot -Destination 'D:\RespaldoPrivado\Dulce'
$backup
```

El comando produce un archivo `.dump` en formato personalizado y su archivo `.sha256`. El respaldo abarca la base de datos y su historial de migraciones. La configuración de la aplicación y las llaves del entorno se administran por separado. [Documentación de pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html).

## Verificar la restauración

Prepara una instancia local aislada en `127.0.0.1` con un usuario que pueda crear bases. Restaura únicamente archivos de un origen de confianza y conserva ambos archivos con su nombre original. [Documentación de pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html).

```powershell
./scripts/Test-DulceDatabaseRestore.ps1 -Archive $backup.Archive -Port 5432 -Username dulce
```

La herramienta verifica el checksum y el contenido del archivo. Crea una base con nombre `dulce_restore_…`, restaura en una transacción y consulta los conteos de migraciones, clientes, pedidos, facturas y cobros. La base de prueba queda disponible para inspección.

Antes del piloto, registra la fecha, la versión del código y los conteos de la prueba. Para verificar el flujo de aplicación, inicia una instancia de prueba apuntando a la base recién restaurada, revisa `/health/ready` y comprueba un pedido, su factura y su saldo. El cambio de conexión de la aplicación en producción requiere un procedimiento de recuperación acordado.
