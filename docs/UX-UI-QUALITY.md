# Revisión de UX/UI del panel

Cada pantalla nueva o modificada debe tener una revisión interna antes de declararse lista. El objetivo de accesibilidad es [WCAG 2.2 nivel AA](https://www.w3.org/TR/WCAG22/). La aprobación interna se registra con evidencia por flujo. Una revisión parcial se registra como pendiente.

## Criterios de revisión

| Área | Evidencia para cerrar la revisión |
| --- | --- |
| Usabilidad | Una persona puede completar la tarea principal con datos de prueba. Verificar navegación, términos en español, confirmaciones y recuperación de errores. |
| Estados | Verificar carga, vacío, éxito, error y permisos cuando apliquen. Los errores deben indicar una acción y conservar los datos ingresados cuando sea posible. |
| Teclado | Completar el flujo con Tab, Shift+Tab y Enter. Revisar orden y visibilidad del foco, entrada a formularios y regreso al cancelar o guardar. |
| Lector de pantalla | Verificar encabezados, etiquetas, valores, instrucciones y anuncios de error o éxito. Probar al menos con NVDA y Edge o Firefox en Windows. |
| Diseño adaptable | Revisar escritorio y móvil. Comprobar redistribución a 320 px CSS y ampliación de texto al 200 %. |
| Contraste y controles | Comprobar 4.5:1 para texto normal, 3:1 para texto grande y componentes cuando corresponda. Revisar tamaño y espaciado de los controles según WCAG 2.2. |
| Evidencia | Registrar pantalla, flujo, versión, navegador, resultado y hallazgos abiertos. Complementar las pruebas manuales con un escáner automatizado cuando esté disponible. |

## Inventario de pantallas actuales

La compilación de TypeScript y Vite pasó. El contraste calculado para el texto principal es 11.82:1, para los botones principales 10.54:1 y para los mensajes de error 6.73:1. El borde de los campos alcanza 3.01:1 sobre el fondo crema. Los resultados de esta revisión de código quedan pendientes de completar con las pruebas en navegador de la tabla.

| Pantalla | Revisado en código | Pendiente en navegador |
| --- | --- | --- |
| Inicio de sesión | Etiquetas, autocompletado, control para mostrar contraseña, mensajes de error y foco al cambiar de sesión. El cierre confirmado limpia los campos y avisa a las demás pestañas del mismo origen. | Autenticación, error y salida con teclado y lector de pantalla. Abrir dos pestañas con una cuenta de prueba, cerrar sesión en una y comprobar que ambas regresan al acceso sin datos de la cuenta anterior. |
| Mi cuenta y cambio de contraseña | Instrucciones vinculadas al campo, foco al abrir y cerrar el formulario, aviso de éxito. | Sesión real, recuperación de errores, lectura de estados y zoom. |
| Clientes y hoteles | Búsqueda etiquetada, estados del listado, campo obligatorio visible, foco al abrir y cerrar alta o edición. | Búsqueda, paginación y guardado con datos de prueba, teclado y lector de pantalla. |
| Accesos del equipo | Navegación de secciones, selección de rol, reglas de contraseña y aviso de creación. | Alta desde Administración, permisos con otro rol, teclado y lector de pantalla. |
| Proveedores | Comparte los controles de búsqueda, paginación, formulario, foco y mensajes del directorio de clientes. | Alta, búsqueda, edición y desactivación con el rol Compras. Revisar teclado, lector de pantalla y redistribución en móvil. |
| Productos y categorías | Estados de carga, vacío, éxito y error. Controles etiquetados, foco en formularios, búsqueda, filtro y paginación. | Crear y renombrar una categoría, registrar un producto, buscarlo y desactivarlo. Revisar teclado, lector de pantalla y redistribución en móvil con Administración y Compras. |
| Precios por cliente | Selectores paginados, importe en MXN, edición con control de concurrencia y mensajes de estado. | Asignar y editar precios para dos clientes con el mismo producto. Verificar permisos, teclado, móvil y lector de pantalla. |
| Cotizaciones | Selección paginada de clientes y partidas con precio, subtotal en MXN, estados de borrador y confirmación, avisos de guardado y error. | Crear, editar y confirmar una cotización, y comprobar su apertura en solo lectura. Revisar teclado, móvil y lector de pantalla. |
| Pedidos de clientes | Captura directa y conversión desde una cotización confirmada, referencia opcional, búsqueda, detalle de partidas y estados de carga, vacío y error. | Capturar un pedido directo, generar otro desde cotización y volver a abrir ambos. Verificar filtros, permisos, teclado, móvil y lector de pantalla. |
| Compras a proveedores | Selección paginada del pedido y proveedor, cantidades pendientes, costo unitario y detalle de compra. | Registrar dos compras parciales del mismo pedido, revisar el rechazo por cantidad excedida y repetir el flujo con teclado, móvil y lector de pantalla. |
| Recepciones | Cantidades recibidas y pendientes por partida, referencia opcional, historial paginado y confirmación de guardado. | Registrar dos recepciones de una compra, comprobar el historial y verificar el flujo con teclado, móvil y lector de pantalla. |
| Inventario | Búsqueda por nombre o SKU, existencias, entradas vinculadas a compras y conteos con motivo e historial. | Comparar existencias con y sin recepciones. Registrar un ajuste y validar el rechazo por saldo desactualizado y la restricción a Administración. Revisar accesibilidad en navegador. |
| Reservas | Captura y liberación por partida, saldos físicos y comprometidos visibles, mensajes de validación y actualización de saldo. | Reservar un SKU en dos pedidos, comprobar el rechazo cuando se agota y revisar el faltante tras un conteo. Validar foco, teclado y móvil. |
| Seguimiento del pedido | Cantidades entregadas y pendientes en el encabezado, avance etiquetado y accesos directos a reservas, entregas y facturación. Los importes solo se consultan en la vista de Administración. | Abrir un pedido desde el panel, recorrer los accesos con teclado y comprobar que el saldo se actualice al registrar un cobro. |
| Entregas e incidencias | Lista de pendientes por defecto, filtro de entregados y acciones de captura al abrir el pedido. Las cantidades listas y pendientes se muestran en el resumen. | Probar el caso UAT-04 a 320 px y en escritorio. Verificar foco al entrar al formulario, actualizar cantidades tras una entrega parcial y comprobar que el pedido completo salga del filtro de pendientes. |
| Cuentas por cobrar y cobros | Acceso directo a los cobros de cada factura, saldo consultado con el historial, validación por campo y retorno a la consulta de origen. | Buscar y filtrar facturas, registrar un cobro parcial y otro que liquide el saldo, y regresar al listado. Verificar que se conserven los filtros, el foco vuelva a la factura o al encabezado y se anuncien los errores de importe y fecha. |
