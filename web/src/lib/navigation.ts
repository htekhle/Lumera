import {
  Activity,
  BadgeCheck,
  Banknote,
  Boxes,
  Building2,
  CalendarDays,
  ClipboardList,
  Cpu,
  FileBarChart,
  FileCheck2,
  FileText,
  Gauge,
  HeartPulse,
  Inbox,
  LayoutDashboard,
  ListChecks,
  type LucideIcon,
  Receipt,
  ScrollText,
  Settings,
  ShieldAlert,
  ShoppingCart,
  Stethoscope,
  Sun,
  Truck,
  UserCog,
  Users,
  Wallet,
  Zap,
} from 'lucide-react';

export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  /** `module:action` required to see this item. */
  permission: string;
  /** Short description shown in the command palette. */
  hint?: string;
}

export interface NavSection {
  label: string;
  items: NavItem[];
}

/**
 * The application's information architecture.
 *
 * Ordered by how often an operator reaches for each area, not alphabetically:
 * the command centre and the service report log sit above everything because
 * they are where the working day starts.
 */
export const NAVIGATION: NavSection[] = [
  {
    label: 'Overview',
    items: [
      {
        label: 'Command Center',
        to: '/',
        icon: LayoutDashboard,
        permission: 'dashboard:read',
        hint: 'Organisation-wide health at a glance',
      },
      {
        label: 'Service Report Log',
        to: '/ib-reports',
        icon: ClipboardList,
        permission: 'ib_reports:read',
        hint: 'IB Manager service delivery record',
      },
      {
        label: 'My Tasks',
        to: '/tasks',
        icon: ListChecks,
        permission: 'tasks:read',
        hint: 'Assigned work across every module',
      },
    ],
  },
  {
    label: 'Care Delivery',
    items: [
      { label: 'Clients', to: '/clients', icon: Users, permission: 'clients:read', hint: 'Client roster and records' },
      { label: 'Scheduling', to: '/scheduling', icon: CalendarDays, permission: 'scheduling:read', hint: 'Appointments and provider calendars' },
      { label: 'Clinical Notes', to: '/clinical/encounters', icon: Stethoscope, permission: 'clinical:read', hint: 'Encounters and documentation status' },
      { label: 'Treatment Plans', to: '/clinical/plans', icon: HeartPulse, permission: 'clinical:read', hint: 'Plans, goals and review dates' },
      { label: 'Referrals & Intake', to: '/referrals', icon: Inbox, permission: 'referrals:read', hint: 'Access pipeline from referral to admission' },
      { label: 'Care Teams', to: '/care-teams', icon: Activity, permission: 'clients:read', hint: 'Integrated pods and panel load' },
    ],
  },
  {
    label: 'Revenue Cycle',
    items: [
      { label: 'Claims', to: '/revenue/claims', icon: Receipt, permission: 'rcm:read', hint: 'Claim status, denials and ageing' },
      { label: 'Payments', to: '/revenue/payments', icon: Banknote, permission: 'rcm:read', hint: 'Posted remittances and patient payments' },
      { label: 'Authorizations', to: '/revenue/authorizations', icon: FileCheck2, permission: 'rcm:read', hint: 'Units authorised, used and expiring' },
      { label: 'Payers', to: '/revenue/payers', icon: Building2, permission: 'rcm:read', hint: 'Contracts and payer performance' },
      { label: 'Service Codes', to: '/revenue/service-codes', icon: FileText, permission: 'rcm:read', hint: 'CPT/HCPCS fee schedule' },
    ],
  },
  {
    label: 'Workforce',
    items: [
      { label: 'Staff Directory', to: '/workforce/staff', icon: UserCog, permission: 'staff:read', hint: 'Employees, roles and reporting lines' },
      { label: 'Credentials', to: '/workforce/credentials', icon: BadgeCheck, permission: 'credentials:read', hint: 'Licensure and clearance expiry' },
      { label: 'Timesheets', to: '/workforce/timesheets', icon: CalendarDays, permission: 'timesheets:read', hint: 'Hours, approvals and billable ratio' },
    ],
  },
  {
    label: 'Finance',
    items: [
      { label: 'Budgets', to: '/finance/budgets', icon: Gauge, permission: 'finance:read', hint: 'Budget vs actual by program' },
      { label: 'Payables', to: '/finance/payables', icon: Wallet, permission: 'finance:read', hint: 'Vendor invoices and due dates' },
      { label: 'Expenses', to: '/finance/expenses', icon: Receipt, permission: 'finance:read', hint: 'Staff reimbursements and mileage' },
      { label: 'Purchase Orders', to: '/finance/purchase-orders', icon: ShoppingCart, permission: 'procurement:read', hint: 'Procurement pipeline' },
      { label: 'Vendors', to: '/finance/vendors', icon: Truck, permission: 'vendors:read', hint: 'Supplier records and spend' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { label: 'Assets', to: '/operations/assets', icon: Cpu, permission: 'assets:read', hint: 'Equipment, vehicles and plant' },
      { label: 'Energy', to: '/operations/energy', icon: Zap, permission: 'energy:read', hint: 'Consumption, generation and carbon' },
      { label: 'Inventory', to: '/operations/inventory', icon: Boxes, permission: 'inventory:read', hint: 'Supplies and reorder points' },
      { label: 'Locations', to: '/operations/locations', icon: Building2, permission: 'admin:read', hint: 'Sites and facilities' },
    ],
  },
  {
    label: 'Governance',
    items: [
      { label: 'Incidents', to: '/compliance/incidents', icon: ShieldAlert, permission: 'compliance:read', hint: 'Events, severity and corrective action' },
      { label: 'Audits', to: '/compliance/audits', icon: FileCheck2, permission: 'compliance:read', hint: 'CARF, Medicaid and internal reviews' },
      { label: 'Policies', to: '/compliance/policies', icon: ScrollText, permission: 'compliance:read', hint: 'Policy library and review dates' },
      { label: 'Reports', to: '/reports', icon: FileBarChart, permission: 'reports:read', hint: 'Productivity, AR ageing and energy' },
      { label: 'Audit Trail', to: '/admin/audit-log', icon: ScrollText, permission: 'audit:read', hint: 'Every change, who made it and when' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { label: 'Users & Roles', to: '/admin/users', icon: UserCog, permission: 'admin:read', hint: 'Accounts and the permission matrix' },
      { label: 'Programs', to: '/admin/programs', icon: Sun, permission: 'admin:read', hint: 'Service lines and program setup' },
      { label: 'Settings', to: '/admin/settings', icon: Settings, permission: 'admin:read', hint: 'Organisation configuration' },
    ],
  },
];

/** Flattened list, used by the command palette. */
export const ALL_NAV_ITEMS: NavItem[] = NAVIGATION.flatMap((section) => section.items);
