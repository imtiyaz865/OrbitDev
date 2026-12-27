import { OrganiserAccessSection } from '../../components/admin/OrganiserAccessSection.jsx'

export function AdminOrganisersPage() {
  return (
    <div className="admin-page admin-organisers-page">
      <div className="admin-page-heading">
        <div>
          <h1>Organisers</h1>
          <p className="admin-page-subtitle">Manage community organiser portal accounts, passwords, and access.</p>
        </div>
      </div>

      <OrganiserAccessSection />
    </div>
  )
}
