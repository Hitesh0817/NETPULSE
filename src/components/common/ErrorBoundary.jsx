import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

function ErrorBoundaryFallback({ errorMessage, onReset }) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#080B12] px-6 py-12"
    >
      <div className="max-w-md w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] p-6">
        <h1 className="text-xl font-semibold text-slate-900 dark:text-[#F8FAFC]">
          {t('Interface Error')}
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">{t(errorMessage)}</p>
        <button
          type="button"
          onClick={onReset}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-500 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {t('Reload View')}
        </button>
      </div>
    </div>
  );
}

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <ErrorBoundaryFallback
          errorMessage={this.state.errorMessage}
          onReset={this.handleReset}
        />
      );
    }

    return this.props.children;
  }
}
