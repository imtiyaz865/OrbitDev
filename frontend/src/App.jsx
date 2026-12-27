import { lazy, Suspense } from "react";
import { Route, Routes } from "react-router-dom";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { ThemeProvider } from "./hooks/ThemeContext.jsx";
import { PageTransitionProvider } from "./hooks/PageTransitionContext.jsx";
import { publicRouteImporters } from "./utils/routePreload.js";
import { Analytics } from "@vercel/analytics/react"

const PublicLayout = lazy(publicRouteImporters.PublicLayout);
const EventsPage = lazy(publicRouteImporters.EventsPage);
const HomePage = lazy(publicRouteImporters.HomePage);
const CommunityPage = lazy(publicRouteImporters.CommunityPage);
const CommunitiesPage = lazy(publicRouteImporters.CommunitiesPage);
const EventDetailPage = lazy(publicRouteImporters.EventDetailPage);
const AttendingPage = lazy(() =>
  import("./pages/AttendingPage.jsx").then((module) => ({
    default: module.AttendingPage,
  })),
);
const HostingPage = lazy(() =>
  import("./pages/HostingPage.jsx").then((module) => ({
    default: module.HostingPage,
  })),
);
const CollaborationsPage = lazy(() =>
  import("./pages/CollaborationsPage.jsx").then((module) => ({
    default: module.CollaborationsPage,
  })),
);
const ComingSoonPage = lazy(() =>
  import("./pages/ComingSoonPage.jsx").then((module) => ({
    default: module.ComingSoonPage,
  })),
);
const NotFoundPage = lazy(publicRouteImporters.NotFoundPage);
const AdminLoginPage = lazy(() =>
  import("./pages/admin/AdminLoginPage.jsx").then((module) => ({
    default: module.AdminLoginPage,
  })),
);
const AdminLayout = lazy(() =>
  import("./pages/admin/AdminLayout.jsx").then((module) => ({
    default: module.AdminLayout,
  })),
);
const AdminDashboardPage = lazy(() =>
  import("./pages/admin/AdminDashboardPage.jsx").then((module) => ({
    default: module.AdminDashboardPage,
  })),
);
const AdminEventsPage = lazy(() =>
  import("./pages/admin/AdminEventsPage.jsx").then((module) => ({
    default: module.AdminEventsPage,
  })),
);
const AdminCommunitiesPage = lazy(() =>
  import("./pages/admin/AdminCommunitiesPage.jsx").then((module) => ({
    default: module.AdminCommunitiesPage,
  })),
);
const AdminOrganisersPage = lazy(() =>
  import("./pages/admin/AdminOrganisersPage.jsx").then((module) => ({
    default: module.AdminOrganisersPage,
  })),
);
const AdminVenuesPage = lazy(() =>
  import("./pages/admin/AdminVenuesPage.jsx").then((module) => ({
    default: module.AdminVenuesPage,
  })),
);
const AdminSponsorsPage = lazy(() =>
  import("./pages/admin/AdminSponsorsPage.jsx").then((module) => ({
    default: module.AdminSponsorsPage,
  })),
);
const AdminCollaborationsPage = lazy(() =>
  import("./pages/admin/AdminCollaborationsPage.jsx").then((module) => ({
    default: module.AdminCollaborationsPage,
  })),
);
const AdminImportPage = lazy(() =>
  import("./pages/admin/AdminImportPage.jsx").then((module) => ({
    default: module.AdminImportPage,
  })),
);
const AdminEventEditorPage = lazy(() =>
  import("./pages/admin/AdminEventEditorPage.jsx").then((module) => ({
    default: module.AdminEventEditorPage,
  })),
);
const AdminSettingsPage = lazy(() =>
  import("./pages/admin/AdminSettingsPage.jsx").then((module) => ({
    default: module.AdminSettingsPage,
  })),
);
const AdminWeeklyUpdatePage = lazy(() =>
  import("./pages/admin/AdminWeeklyUpdatePage.jsx").then((module) => ({
    default: module.AdminWeeklyUpdatePage,
  })),
);
const OrganiserLoginPage = lazy(() =>
  import("./pages/organiser/OrganiserLoginPage.jsx").then((module) => ({
    default: module.OrganiserLoginPage,
  })),
);
const OrganiserLayout = lazy(() =>
  import("./pages/organiser/OrganiserLayout.jsx").then((module) => ({
    default: module.OrganiserLayout,
  })),
);
const OrganiserDashboardPage = lazy(() =>
  import("./pages/organiser/OrganiserDashboardPage.jsx").then((module) => ({
    default: module.OrganiserDashboardPage,
  })),
);
const OrganiserVenuesPage = lazy(() =>
  import("./pages/organiser/OrganiserVenuesPage.jsx").then((module) => ({
    default: module.OrganiserVenuesPage,
  })),
);
const OrganiserEventsPage = lazy(() =>
  import("./pages/organiser/OrganiserEventsPage.jsx").then((module) => ({
    default: module.OrganiserEventsPage,
  })),
);
const OrganiserSponsorsPage = lazy(() =>
  import("./pages/organiser/OrganiserSponsorsPage.jsx").then((module) => ({
    default: module.OrganiserSponsorsPage,
  })),
);
const ResetPassword = lazy(() => import("./pages/ResetPassword.jsx"));

function RouteLoading() {
  return (
    <main className="route-loading" role="status">
      Loading
    </main>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PageTransitionProvider>
        <ErrorBoundary>
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/events" element={<EventsPage />} />
                <Route path="/events/:slug" element={<EventDetailPage />} />
                <Route path="/community" element={<CommunityPage />} />
                <Route path="/communities" element={<CommunitiesPage />} />
                <Route path="/attending" element={<AttendingPage />} />
                <Route path="/hosting" element={<HostingPage />} />
                <Route path="/collaborate" element={<CollaborationsPage />} />
                <Route path="/coming-soon" element={<ComingSoonPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
              <Route path="/admin/login" element={<AdminLoginPage />} />
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<AdminDashboardPage />} />
                <Route path="events" element={<AdminEventsPage />} />
                <Route path="communities" element={<AdminCommunitiesPage />} />
                <Route path="organisers" element={<AdminOrganisersPage />} />
                <Route path="venues" element={<AdminVenuesPage />} />
                <Route path="sponsors" element={<AdminSponsorsPage />} />
                <Route
                  path="collaborations"
                  element={<AdminCollaborationsPage />}
                />
                <Route
                  path="weekly-update"
                  element={<AdminWeeklyUpdatePage />}
                />
                <Route path="import" element={<AdminImportPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
                <Route
                  path="events/:id/edit"
                  element={<AdminEventEditorPage />}
                />
              </Route>
              <Route path="/organiser/login" element={<OrganiserLoginPage />} />
              <Route path="/organiser" element={<OrganiserLayout />}>
                <Route index element={<OrganiserDashboardPage />} />
                <Route path="dashboard" element={<OrganiserDashboardPage />} />
                <Route path="venues" element={<OrganiserVenuesPage />} />
                <Route path="events" element={<OrganiserEventsPage />} />
                <Route path="sponsors" element={<OrganiserSponsorsPage />} />
              </Route>
              <Route path="/reset-password" element={<ResetPassword />} />
            </Routes>
            <Analytics />
          </Suspense>
        </ErrorBoundary>
      </PageTransitionProvider>
    </ThemeProvider>
  );
}
