import Button from './Button'
import Icon from './Icon'

function Pagination({ page, totalPages, onPageChange, disabled = false }) {
  if (totalPages <= 1) return null

  return (
    <nav className="pagination" aria-label="Pagination">
      <Button
        variant="secondary"
        disabled={disabled || page <= 1}
        onClick={() => onPageChange(page - 1)}
      >
        <Icon name="arrow-left" size={17} />
        Previous
      </Button>
      <span>Page {page} of {totalPages}</span>
      <Button
        variant="secondary"
        disabled={disabled || page >= totalPages}
        onClick={() => onPageChange(page + 1)}
      >
        Next
        <Icon name="arrow-right" size={17} />
      </Button>
    </nav>
  )
}

export default Pagination
