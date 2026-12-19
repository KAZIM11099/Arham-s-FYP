function Skeleton({ width = '100%', height = '1rem', circle = false, className = '' }) {
  const classNames = ['skeleton', circle ? 'skeleton-circle' : '', className]
    .filter(Boolean)
    .join(' ')

  return (
    <span
      className={classNames}
      style={{ '--skeleton-width': width, '--skeleton-height': height }}
      aria-hidden="true"
    />
  )
}

function SkeletonCard({ rows = 3 }) {
  return (
    <div className="skeleton-card" aria-hidden="true">
      <div className="skeleton-card-heading">
        <Skeleton width="2.75rem" height="2.75rem" circle />
        <div className="skeleton-row-content">
          <Skeleton width="48%" />
          <Skeleton width="30%" height="0.75rem" />
        </div>
      </div>
      <div className="skeleton-lines">
        {Array.from({ length: rows }, (_, index) => (
          <Skeleton key={index} width={index === rows - 1 ? '68%' : '100%'} height="0.8rem" />
        ))}
      </div>
    </div>
  )
}

function SkeletonRow({ avatar = true }) {
  return (
    <div className="skeleton-row" aria-hidden="true">
      {avatar ? <Skeleton width="2.5rem" height="2.5rem" circle /> : null}
      <div className="skeleton-row-content">
        <Skeleton width="42%" height="0.85rem" />
        <Skeleton width="68%" height="0.7rem" />
      </div>
      <Skeleton width="4.25rem" height="0.85rem" />
    </div>
  )
}

function SkeletonTable({ rows = 4, columns = 5 }) {
  return (
    <div
      className="skeleton-table"
      style={{ '--skeleton-columns': columns }}
      aria-hidden="true"
    >
      {Array.from({ length: rows }, (_, rowIndex) => (
        <div className="skeleton-table-row" key={rowIndex}>
          {Array.from({ length: columns }, (_, columnIndex) => (
            <Skeleton
              key={columnIndex}
              width={columnIndex === columns - 1 ? '72%' : '100%'}
              height="0.85rem"
            />
          ))}
        </div>
      ))}
    </div>
  )
}

export { Skeleton, SkeletonCard, SkeletonRow, SkeletonTable }
