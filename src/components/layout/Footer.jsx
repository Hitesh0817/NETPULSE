import { NAV_ITEMS } from '../../utils/navigation.js';
import { useI18n } from '../../i18n/I18nContext.jsx';

export function Footer({ onNavigate }) {
  const { t } = useI18n();

  const handleLinkClick = (event, viewId) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
      return;
    }
    event.preventDefault();
    onNavigate(viewId);
  };

  return (
    <footer className="border-t border-slate-200/80 dark:border-slate-800/80 bg-[#F8FAFC] dark:bg-[#07080A]">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
        <div className="text-xs text-slate-500 dark:text-[#94A3B8]">
          <span className="font-display font-semibold text-slate-700 dark:text-[#F8FAFC]">
            NETPULSE
          </span>
          <span aria-hidden="true" className="mx-2">
            ·
          </span>
          <span>{t('Real-Time Network Performance Diagnostics')}</span>
        </div>

        <nav
          aria-label={t('Footer Navigation')}
          className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500 dark:text-[#94A3B8]"
        >
          {NAV_ITEMS.map((item) => (
            <a
              key={item.id}
              href={item.path}
              onClick={(event) => handleLinkClick(event, item.id)}
              className="inline-flex min-h-[44px] sm:min-h-0 items-center rounded-sm hover:text-slate-900 dark:hover:text-[#F8FAFC] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#3B82F6]"
            >
              {t(item.label)}
            </a>
          ))}
        </nav>
      </div>
    </footer>
  );
}
