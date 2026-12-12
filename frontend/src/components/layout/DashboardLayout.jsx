import { useState } from 'react';
import { NavLink } from 'react-router-dom';

const NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/accounts', label: 'Connected Accounts' },
  { to: '/create', label: 'Create Post' },
  { to: '/history', label: 'Publishing History' },
];

export default function DashboardLayout({ session, onLogout, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const isMock = session?.mode === 'mock';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 lg:flex">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-white transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-5">
          <div>
            <span className="text-sm font-bold tracking-tight text-slate-900">Social Studio</span>
            <p className="text-[11px] text-slate-500">Multi-Platform Manager</p>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            aria-label="Close navigation"
          >
            ✕
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-slate-200 p-4">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span className="truncate font-medium text-slate-800">
              Admin: {session?.username || 'admin'}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 lg:hidden"
              aria-label="Open navigation"
            >
              Menu
            </button>
            <span className="text-sm font-medium text-slate-600">Shared Agency Workspace</span>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              isMock ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900'
            }`}
          >
            {isMock ? 'MOCK MODE' : 'LIVE MODE'}
          </span>
        </header>

        <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 sm:px-6">
          {isMock && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950"
            >
              <strong>Mock Mode Active:</strong> Connections and post submissions are simulated on the
              backend and will <strong>not</strong> post to live Instagram or Facebook accounts.
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
