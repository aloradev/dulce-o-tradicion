export type Section = 'dashboard' | 'customers' | 'suppliers' | 'catalog' | 'prices' | 'quotes' | 'orders' | 'deliveries' | 'receivables' | 'purchases' | 'inventory' | 'staff' | 'account'

type NavigationItem = { id: Section; label: string; icon: string }

export const navigation: { id: string; label: string; items: NavigationItem[] }[] = [
  {
    id: 'overview',
    label: 'General',
    items: [
      { id: 'dashboard', label: 'Panel operativo', icon: 'M3 3h8v8H3z M15 3h6v5h-6z M3 15h8v6H3z M15 12h6v9h-6z' },
    ],
  },
  {
    id: 'sales',
    label: 'Ventas y cobranza',
    items: [
      { id: 'customers', label: 'Clientes y hoteles', icon: 'M4 21V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v16 M17 9h3v12 M2 21h20 M8 7h1m3 0h1m-5 4h1m3 0h1m-5 4h1m3 0h1 M9 21v-3h3v3' },
      { id: 'prices', label: 'Precios por cliente', icon: 'M3 4h8l10 10-7 7L4 11z M7.5 8h.01' },
      { id: 'quotes', label: 'Cotizaciones', icon: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M14 3v6h6 M8 13h8m-8 4h6' },
      { id: 'orders', label: 'Pedidos de clientes', icon: 'M9 4H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3 M9 3h6v4H9z M8 14l2 2 5-5' },
      { id: 'receivables', label: 'Cuentas por cobrar', icon: 'M19 8V5H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h14v-3 M3 8h16a2 2 0 0 1 2 2v7h-5a3 3 0 0 1 0-6h5 M16 14h.01' },
    ],
  },
  {
    id: 'operations',
    label: 'Operación',
    items: [
      { id: 'suppliers', label: 'Proveedores', icon: 'M4 11v10h16V11 M3 8l2-5h14l2 5v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0z M10 21v-5h4v5' },
      { id: 'catalog', label: 'Productos y categorías', icon: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z' },
      { id: 'purchases', label: 'Compras a proveedores', icon: 'M3 3h2l2.6 11h11l2.4-7H6 M9 19h.01m8 0h.01 M10 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z M18 19a1 1 0 1 1-2 0 1 1 0 0 1 2 0z' },
      { id: 'inventory', label: 'Inventario', icon: 'M3 7l9-4 9 4v10l-9 4-9-4z M3 7l9 4 9-4 M12 11v10 M8 5l9 4' },
      { id: 'deliveries', label: 'Entregas', icon: 'M5 17H3V6h12v11h-5 M15 9h4l3 4v4h-2 M12 17h3 M10 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z M20 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z' },
    ],
  },
  {
    id: 'administration',
    label: 'Administración',
    items: [
      { id: 'staff', label: 'Accesos del equipo', icon: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2 M3 11a3 3 0 0 1 1-5.8 M21 11a3 3 0 0 0-1-5.8 M2 20v-2a4 4 0 0 1 2-3.5 M22 20v-2a4 4 0 0 0-2-3.5' },
      { id: 'account', label: 'Mi cuenta', icon: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M4 21v-2a4 4 0 0 1 4-4h8a4 4 0 0 1 4 4v2' },
    ],
  },
]
