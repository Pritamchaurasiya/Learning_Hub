import { type ReactNode } from 'react'
import { cn } from '../../utils/cn'

interface Column<T> {
  key: string
  header: string
  render?: (item: T) => ReactNode
  className?: string
}

interface TableProps<T> {
  data: T[]
  columns: Column<T>[]
  keyField: keyof T
  className?: string
  ariaLabel?: string
  onRowClick?: (item: T) => void
}

export function Table<T extends Record<string, unknown>>({
  data,
  columns,
  keyField,
  className,
  ariaLabel = 'Data table',
  onRowClick,
}: TableProps<T>) {
  return (
    <div
      className={cn(
        'w-full overflow-x-auto custom-scrollbar focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-xl',
        className
      )}
      tabIndex={0}
      role="region"
      aria-label={ariaLabel}
    >
      <table className="w-full min-w-[600px] border-collapse">
        <thead>
          <tr className="border-b border-gray-200 dark:border-gray-700">
            {columns.map(column => (
              <th
                key={column.key}
                scope="col"
                className={cn(
                  'px-4 py-3 text-left text-sm font-semibold text-gray-600 dark:text-gray-300',
                  column.className
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map(item => (
            <tr
              // eslint-disable-next-line security/detect-object-injection
              key={String(item[keyField])}
              tabIndex={onRowClick ? 0 : undefined}
              onClick={() => onRowClick?.(item)}
              onKeyDown={
                onRowClick
                  ? e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onRowClick(item)
                      }
                    }
                  : undefined
              }
              className={cn(
                'border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors',
                onRowClick &&
                  'cursor-pointer focus-visible:outline-none focus-visible:bg-primary-50/60 dark:focus-visible:bg-primary-900/20'
              )}
            >
              {columns.map(column => (
                <td key={column.key} className={cn('px-4 py-3', column.className)}>
                  {column.render ? column.render(item) : String(item[column.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
