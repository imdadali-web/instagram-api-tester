import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  BrandMark,
  IconAccounts,
  IconCalendar,
  IconClose,
  IconCreate,
  IconHistory,
  IconLogout,
  IconMenu,
  IconOverview,
  IconSidebarToggle,
} from '../ui/Icons.jsx';
import { Badge, Button, Tooltip } from '../ui/Primitives.jsx';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true, Icon: IconOverview },
  { to: '/accounts', label: 'Connected Accounts', Icon: IconAccounts },
  { to: '/create', label: 'Create Post', Icon: IconCreate },
  { to: '/calendar', label: 'Publishing Calendar', Icon: IconCalendar },
  { to: '/history', label: 'Publishing History', Icon: IconHistory },
];

const SIDEBAR_STORAGE_KEY = 'social_studio_sidebar_collapsed';

export default function DashboardLayout({ session, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // Ignore storage failures
    }
  }, [collapsed]);

  const isMock = session?.mode === 'mock';
  const username = session?.username || 'admin';
  const initials = username.slice(0, 2).toUpperCase();

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#111827] lg:flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-[#0F172A]/35 backdrop-blur-[1px] lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex flex-col border-r border-[#E2E8F0] bg-white transition-all duration-200 ease-out lg:sticky lg:top-0 lg:h-screen ${
          mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full w-64 lg:translate-x-0'
        } ${collapsed ? 'lg:w-[76px]' : 'lg:w-64'}`}
      >
        <div
          className={`flex h-16 shrink-0 items-center border-b border-[#E2E8F0] px-4 ${
            collapsed ? 'lg:justify-center' : 'justify-between'
          }`}
        >
          <Link to="/" className="flex items-center gap-3 min-w-0">
            <BrandMark className="h-8 w-8" />
            {(!collapsed || mobileOpen) && (
              <div className="min-w-0">
                <span className="block truncate text-sm font-semibold tracking-[-0.01em] text-[#111827]">
                  Social Studio
                </span>
                <span className="block truncate text-[11px] text-[#64748B]">Publishing Suite</span>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] lg:hidden"
            aria-label="Close navigation"
          >
            <IconClose className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1.5 overflow-y-auto px-3 py-4" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, label, end, Icon }) => {
            const linkEl = (
              <NavLink
                key={to}
                to={to}
                end={end}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                    collapsed && !mobileOpen ? 'lg:justify-center lg:px-2' : 'gap-3'
                  } ${
                    isActive
                      ? 'bg-[#EEF2FF] text-[#4F46E5] shadow-[inset_0_0_0_1px_rgba(99,102,241,0.18)]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className={`h-[18px] w-[18px] shrink-0 transition-colors ${
                        isActive ? 'text-[#6366F1]' : 'text-[#64748B] group-hover:text-[#111827]'
                      }`}
                    />
                    {(!collapsed || mobileOpen) && <span className="truncate">{label}</span>}
                  </>
                )}
              </NavLink>
            );

            if (collapsed && !mobileOpen) {
              return (
                <div key={to} className="flex justify-center">
                  <Tooltip content={label} position="right">
                    {linkEl}
                  </Tooltip>
                </div>
              );
            }
            return linkEl;
          })}
        </nav>

        <div className="shrink-0 border-t border-[#E2E8F0] p-3">
          {collapsed && !mobileOpen ? (
            <div className="flex flex-col items-center gap-2">
              <Tooltip content={`Signed in as ${username}`} position="right">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-semibold text-[#4F46E5]">
                  {initials}
                </span>
              </Tooltip>
              <Tooltip content="Sign out" position="right">
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign out"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827]"
                >
                  <IconLogout className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-lg bg-[#F8FAFC] p-2.5 border border-[#E2E8F0]">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EEF2FF] text-xs font-semibold text-[#4F46E5]">
                  {initials}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-[#111827]">{username}</p>
                  <p className="text-[11px] text-[#64748B]">Workspace Admin</p>
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={onLogout} title="Sign out" className="px-2">
                <IconLogout className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E2E8F0] bg-white/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827] lg:hidden"
              aria-label="Open navigation"
            >
              <IconMenu className="h-4 w-4" />
            </button>

            <Tooltip content={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} position="right">
              <button
                type="button"
                onClick={() => setCollapsed((prev) => !prev)}
                className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#64748B] transition hover:bg-[#F8FAFC] hover:text-[#111827] lg:inline-flex"
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                <IconSidebarToggle collapsed={collapsed} className="h-4 w-4" />
              </button>
            </Tooltip>

            <div className="hidden sm:flex items-center gap-2 pl-1">
              <span className="text-xs font-medium text-[#64748B]">Workspace</span>
              <span className="text-[#CBD5E1]">/</span>
              <span className="text-sm font-medium text-[#111827]">Shared Agency Studio</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <Badge variant={isMock ? 'warning' : 'success'} dot>
              {isMock ? 'Mock Mode' : 'Live Mode'}
            </Badge>

            <Link
              to="/create"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#6366F1] px-3 text-xs font-medium text-white shadow-[0_1px_2px_rgba(99,102,241,0.2)] transition hover:bg-[#4F46E5]"
            >
              <IconCreate className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Post</span>
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 space-y-6 px-4 py-6 sm:px-6 lg:px-8">
          {isMock && (
            <div
              role="status"
              className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-2.5 text-xs text-[#92400E]"
            >
              <strong className="font-semibold">Mock Mode Active:</strong> Connections and publishing calls
              are simulated locally and will <strong>not</strong> post to live Instagram or Facebook accounts.
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
