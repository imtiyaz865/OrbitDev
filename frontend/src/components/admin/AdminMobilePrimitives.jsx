import { ArrowLeft, ArrowRight, MoreHorizontal } from 'lucide-react'

export function AdminMobileListRow({
  logo = null,
  title,
  subtitle = '',
  onRowClick,
  menuItems = [],
  menuOpen = false,
  onToggleMenu,
  actionLabel = 'Actions',
  children = null,
}) {
  return (
    <article className="admin-mobile-row">
      <div
        className={`admin-mobile-row-main${onRowClick ? ' is-clickable' : ''}`}
        role={onRowClick ? 'button' : undefined}
        tabIndex={onRowClick ? 0 : undefined}
        onClick={onRowClick}
        onKeyDown={onRowClick ? (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onRowClick()
          }
        } : undefined}
      >
        {logo && <div className="admin-mobile-row-logo">{logo}</div>}
        <div className="admin-mobile-row-copy">
          <strong className="admin-mobile-row-title">{title}</strong>
          {subtitle && <span className="admin-mobile-row-subtitle">{subtitle}</span>}
        </div>
        {menuItems.length > 0 && (
          <div className="venue-mobile-menu-wrap" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="venue-mobile-more-btn"
              aria-label={actionLabel}
              aria-expanded={menuOpen}
              onClick={onToggleMenu}
            >
              <MoreHorizontal size={18} />
            </button>
            {menuOpen && (
              <div className="venue-mobile-menu" role="menu">
                {menuItems.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    role="menuitem"
                    className={item.danger ? 'is-danger' : undefined}
                    disabled={item.disabled}
                    onClick={item.onClick}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
      {children}
    </article>
  )
}

export function AdminMobilePagination({
  page,
  totalPages,
  onPrev,
  onNext,
  ariaLabel = 'Pages',
}) {
  return (
    <nav className="admin-pagination admin-shared-pagination" aria-label={ariaLabel}>
      <button
        type="button"
        className="admin-secondary-button"
        onClick={onPrev}
        disabled={page <= 1}
      >
        <ArrowLeft size={14} /> Previous
      </button>
      <span className="admin-pagination-info">{page} of {totalPages}</span>
      <button
        type="button"
        className="admin-secondary-button"
        onClick={onNext}
        disabled={page >= totalPages}
      >
        Next <ArrowRight size={14} />
      </button>
    </nav>
  )
}
