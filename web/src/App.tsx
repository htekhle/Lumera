import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { EmptyState, Spinner, ToastProvider } from './components/ui';
import { useAuth } from './lib/auth';
import { SignIn } from './pages/SignIn';
import { Dashboard } from './pages/Dashboard';
import { ClientDetail } from './pages/ClientDetail';
import { EnergyPage } from './pages/Energy';
import { ReportsPage } from './pages/Reports';
import { AdminUsersPage, AuditLogPage, SettingsPage } from './pages/Admin';
import { IbReportLog } from './pages/ib/IbReportLog';
import { IbReportDetail } from './pages/ib/IbReportDetail';
import {
  CareTeamsPage,
  ClientsPage,
  EncountersPage,
  ReferralsPage,
  SchedulingPage,
  TreatmentPlansPage,
} from './pages/modules/care';
import {
  AuthorizationsPage,
  ClaimsPage,
  PayersPage,
  PaymentsPage,
  ServiceCodesPage,
} from './pages/modules/revenue';
import { CredentialsPage, StaffPage, TimesheetsPage } from './pages/modules/workforce';
import {
  AssetsPage,
  BudgetsPage,
  ExpensesPage,
  InventoryPage,
  LocationsPage,
  PayablesPage,
  PurchaseOrdersPage,
  VendorsPage,
} from './pages/modules/operations';
import {
  AuditsPage,
  IncidentsPage,
  PoliciesPage,
  ProgramsPage,
  TasksPage,
} from './pages/modules/governance';

/** Renders `element` only when the signed-in role holds the permission. */
function Guarded({ permission, element }: { permission: string; element: JSX.Element }) {
  const { can } = useAuth();
  const [module, action = 'read'] = permission.split(':');
  if (can(module, action)) return element;
  return (
    <EmptyState
      title="You don't have access to this area"
      description="Your role doesn't include this module. If you need it, ask a General Manager to adjust your permissions."
    />
  );
}

export function App() {
  const { session, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-canvas">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (!session) {
    return (
      <ToastProvider>
        <SignIn />
      </ToastProvider>
    );
  }

  const guarded = (permission: string, element: JSX.Element) => (
    <Guarded permission={permission} element={element} />
  );

  return (
    <ToastProvider>
      <AppShell>
        <Routes>
          <Route path="/" element={guarded('dashboard:read', <Dashboard />)} />

          {/* IB Manager Service Report Log */}
          <Route path="/ib-reports" element={guarded('ib_reports:read', <IbReportLog />)} />
          <Route path="/ib-reports/:id" element={guarded('ib_reports:read', <IbReportDetail />)} />

          {/* Care delivery */}
          <Route path="/clients" element={guarded('clients:read', <ClientsPage />)} />
          <Route path="/clients/:id" element={guarded('clients:read', <ClientDetail />)} />
          <Route path="/care-teams" element={guarded('clients:read', <CareTeamsPage />)} />
          <Route path="/scheduling" element={guarded('scheduling:read', <SchedulingPage />)} />
          <Route path="/clinical/encounters" element={guarded('clinical:read', <EncountersPage />)} />
          <Route path="/clinical/plans" element={guarded('clinical:read', <TreatmentPlansPage />)} />
          <Route path="/referrals" element={guarded('referrals:read', <ReferralsPage />)} />

          {/* Revenue cycle */}
          <Route path="/revenue/claims" element={guarded('rcm:read', <ClaimsPage />)} />
          <Route path="/revenue/payments" element={guarded('rcm:read', <PaymentsPage />)} />
          <Route path="/revenue/authorizations" element={guarded('rcm:read', <AuthorizationsPage />)} />
          <Route path="/revenue/payers" element={guarded('rcm:read', <PayersPage />)} />
          <Route path="/revenue/service-codes" element={guarded('rcm:read', <ServiceCodesPage />)} />

          {/* Workforce */}
          <Route path="/workforce/staff" element={guarded('staff:read', <StaffPage />)} />
          <Route path="/workforce/credentials" element={guarded('credentials:read', <CredentialsPage />)} />
          <Route path="/workforce/timesheets" element={guarded('timesheets:read', <TimesheetsPage />)} />

          {/* Finance */}
          <Route path="/finance/budgets" element={guarded('finance:read', <BudgetsPage />)} />
          <Route path="/finance/payables" element={guarded('finance:read', <PayablesPage />)} />
          <Route path="/finance/expenses" element={guarded('finance:read', <ExpensesPage />)} />
          <Route path="/finance/purchase-orders" element={guarded('procurement:read', <PurchaseOrdersPage />)} />
          <Route path="/finance/vendors" element={guarded('vendors:read', <VendorsPage />)} />

          {/* Operations */}
          <Route path="/operations/assets" element={guarded('assets:read', <AssetsPage />)} />
          <Route path="/operations/energy" element={guarded('energy:read', <EnergyPage />)} />
          <Route path="/operations/inventory" element={guarded('inventory:read', <InventoryPage />)} />
          <Route path="/operations/locations" element={guarded('admin:read', <LocationsPage />)} />

          {/* Governance */}
          <Route path="/compliance/incidents" element={guarded('compliance:read', <IncidentsPage />)} />
          <Route path="/compliance/audits" element={guarded('compliance:read', <AuditsPage />)} />
          <Route path="/compliance/policies" element={guarded('compliance:read', <PoliciesPage />)} />
          <Route path="/compliance/credentials" element={<Navigate to="/workforce/credentials" replace />} />
          <Route path="/reports" element={guarded('reports:read', <ReportsPage />)} />
          <Route path="/tasks" element={guarded('tasks:read', <TasksPage />)} />

          {/* Administration */}
          <Route path="/admin/users" element={guarded('admin:read', <AdminUsersPage />)} />
          <Route path="/admin/programs" element={guarded('admin:read', <ProgramsPage />)} />
          <Route path="/admin/settings" element={guarded('admin:read', <SettingsPage />)} />
          <Route path="/admin/audit-log" element={guarded('audit:read', <AuditLogPage />)} />

          <Route
            path="*"
            element={
              <EmptyState
                title="Page not found"
                description="That address doesn't match any module in Lumera ERP."
              />
            }
          />
        </Routes>
      </AppShell>
    </ToastProvider>
  );
}
