import type { ReactNode } from 'react'

type Column<T> = {
  label: string
  kind?: 'number' | 'actions'
  render: (row: T) => ReactNode
}

export function ResponsiveTable<T>({ label, rows, rowKey, columns }: {
  label: string
  rows: readonly T[]
  rowKey: (row: T) => string
  columns: readonly Column<T>[]
}) {
  return <div className="record-table-container">
    <table className="record-table" role="table" aria-label={label}>
      <thead role="rowgroup">
        <tr role="row">
          {columns.map(column => <th key={column.label} scope="col" role="columnheader"
            className={column.kind && 'record-' + column.kind}>{column.label}</th>)}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map(row => <tr key={rowKey(row)} role="row">
          {columns.map((column, index) => index === 0 ?
            <th key={column.label} scope="row" role="rowheader">{column.render(row)}</th> :
            <td key={column.label} role="cell" className={column.kind && 'record-' + column.kind}>
              {column.kind !== 'actions' && <span className="record-mobile-label" aria-hidden="true">{column.label}</span>}
              <div>{column.render(row)}</div>
            </td>)}
        </tr>)}
      </tbody>
    </table>
  </div>
}
