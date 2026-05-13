/**
 * Header halaman dengan area kiri (title + subtitle) dan kanan (actions).
 * Responsif: di mobile, actions melebar ke bawah.
 */
export default function PageHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="relative overflow-hidden border-b border-line bg-surface">
      {/* Subtle mesh accent */}
      <div className="absolute inset-0 bg-mesh-brand opacity-[0.08] pointer-events-none" />
      <div className="relative flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 px-4 lg:px-8 py-5 lg:py-6">
        <div className="flex items-center gap-3 min-w-0">
          {Icon && (
            <div className="shrink-0 w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500/15 to-brand-700/15 text-brand-700 dark:text-brand-300 flex items-center justify-center">
              <Icon size={20} />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl lg:text-2xl font-bold tracking-tight text-ink truncate">
              {title}
            </h1>
            {subtitle && (
              <p className="text-sm text-ink-muted mt-0.5 truncate">{subtitle}</p>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>
        )}
      </div>
    </div>
  );
}
