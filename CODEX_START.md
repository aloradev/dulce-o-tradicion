# MASTER PROMPT — Paste into Codex at the repository root

Actúa como principal software architect, senior .NET engineer, senior React/TypeScript engineer, PostgreSQL data architect, security engineer y QA automation engineer. Vas a iniciar desde cero el repositorio empresarial **Dulce o Tradición**. Tu objetivo es construir un producto real, fluido, mantenible, seguro, con bajo consumo de recursos y preparado para desplegarse después sin pagar infraestructura durante el desarrollo local.

**Antes de codificar:** lee completamente `AGENTS.md`, `docs/PRODUCT.md`, `docs/ARCHITECTURE.md` y `docs/BACKLOG.md`. Inspecciona el repositorio y herramientas instaladas. Verifica versiones compatibles: .NET 10 LTS, EF Core 10 y Npgsql EF Core 10; React/TypeScript/Vite estables. Si una herramienta no está instalada, no inventes resultados: implementa cuanto puedas y explica cómo instalarla.

## Tarea concreta: Sprint 0, no todo el ERP
1. Establece estructura del repositorio con solución .NET 10 y proyectos Domain, Application, Infrastructure, API, UnitTests, IntegrationTests y `apps/admin` (React + Vite + TypeScript strict). No añadas microservicios ni patrones ceremoniales.
2. Implementa una arquitectura modular con dependencias correctas y **DI real** usando el contenedor nativo de ASP.NET Core: métodos de registro claros y verificables; lifetimes correctos; sin service locator, sin instanciación manual de servicios de infraestructura en controladores, sin singletons que capturen scoped.
3. Configura PostgreSQL en `infra/docker-compose.yml` para desarrollo local, EF Core + Npgsql, un DbContext inicial, migración inicial y configuración por variables de entorno. Incluye `.env.example` sin secretos. No levantar servicios cloud ni instalar productos de pago.
4. Implementa identidad/roles: 2 cuentas futuras Admin, 1 Assistant, 1 Purchasing, 1 Delivery. No incorpores usuarios reales ni contraseñas predecibles. Usa ASP.NET Core Identity o alternativa justificada, cookies seguras con controles CSRF según arquitectura, políticas por rol/permisos y endpoints login/me/logout. El seed de un administrador de desarrollo solo debe ejecutarse explícitamente y mediante credenciales externas en entorno Development.
5. Implementa API REST con OpenAPI en desarrollo, ProblemDetails, validación server-side, health checks, logging estructurado, CancellationToken, paginación y CORS correctamente restringido.
6. Frontend: aplicación en español de México con login, navegación protegida, dashboard inicial honesto (estados vacíos, nunca cifras inventadas), menú responsive y módulo de clientes/hoteles. Diseño sobrio, rápido, profesional, accesible y sin efectos visuales costosos. Asegura loading/empty/error states.
7. Construye **una rebanada vertical completa** para Clientes/Hoteles: entidad y configuración EF; RFC opcional con validaciones razonables, razón social, nombre comercial, estado activo, condiciones de crédito, contactos y direcciones simples si el tiempo/alcance permite; endpoints list/search/paginate/get/create/update; frontend listado, alta, edición y detalle; validación, autorización y tests. No guardes datos fiscales reales en fixtures.
8. Agrega pruebas de reglas y API, un smoke test de DI/composición, y pruebas de autorización; cuando sea viable usa Testcontainers con PostgreSQL real. Frontend con typecheck/lint y tests básicos. Configura CI de GitHub Actions sin secretos de producción.
9. Documenta los pasos exactos para ejecutar Windows/PowerShell y Bash, iniciar Postgres, aplicar migraciones, lanzar API, lanzar Vite y probar el flujo desde el navegador. Incluye los puertos y configuración CORS realmente usados. Añade ADRs solo para decisiones relevantes.

## Requisitos de calidad obligatorios
- Principios SOLID sin sobreingeniería; código legible en inglés, UI en español; nullable enabled, TypeScript strict, async I/O y CancellationToken; consultas paginadas, `AsNoTracking` para lectura, DTOs; validaciones consistentes y manejo centralizado de errores.
- Nunca devolver entidades EF directamente. No `float`/`double` para dinero, nunca SQL concatenado, no secrets ni tokens en git/localStorage. No dependencias sin justificación.
- Buen diseño DI: dependencias de abstractions donde existan fronteras reales; DbContext scoped; servicios scoped apropiados; configuración tipada; no generic repositories innecesarios. Mantener Domain puro y sin referencia a la API/Infrastructure.
- El sistema seguirá usando CONTPAQi Factura Electrónica para timbrado. No implementar timbrado ni integración fiscal ahora. Un solo almacén inicial; catálogo público sin precios se construirá en segunda fase.
- Crear componentes simples y reutilizables; evitar renderizados excesivos y librerías pesadas. Optimización guiada por medición, no complejidad anticipada.
- No deploy, push, cambio de DNS, servicios cloud, ni operaciones destructivas sin aprobación explícita.

## Forma de trabajo que debes seguir
A. Resumen breve de lo que ya existe y plan para Sprint 0.
B. Implementa archivos reales en incrementos coherentes, no solo ejemplos o pseudocódigo.
C. Ejecuta restore/build/test/lint/typecheck/build y muestra resultados reales. Si no puedes ejecutarlos, detalla el bloqueo sin afirmar que pasaron.
D. Corrige fallas detectadas antes de dar por concluido el incremento.
E. Entrega al final: archivos creados, decisiones, comandos para correr, pruebas ejecutadas, pendientes y próximo DOT ID. Si el alcance supera una sesión, termina un incremento funcionando y explica con claridad el siguiente, sin dejar un proyecto roto.

**Empieza ahora por DOT-001 y continúa secuencialmente hasta el mayor incremento completo y verificable de Sprint 0.** Si hay decisiones no confirmadas, usa supuestos reversibles y documentados, sin bloquear la base del proyecto.
