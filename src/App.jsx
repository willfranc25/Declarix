import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './components/ui/Toast';
import ErrorBoundary from './components/ErrorBoundary';
import { CompanyProvider } from './context/CompanyContext';
import AppLayout from './components/Layout/AppLayout';

// Todas las páginas son lazy: mantiene Recharts (Dashboard) y demás librerías
// pesadas fuera del bundle inicial que carga la landing pública y el login.
const PortfolioPage = lazy(() => import('./pages/PortfolioPage'));
const ReconcilePage = lazy(() => import('./pages/ReconcilePage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const UploadPage = lazy(() => import('./pages/UploadPage'));
const InvoicesPage = lazy(() => import('./pages/InvoicesPage'));
const InvoiceDetailPage = lazy(() => import('./pages/InvoiceDetailPage'));
const BatchReviewPage = lazy(() => import('./pages/BatchReviewPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const TermsPage = lazy(() => import('./pages/legal/TermsPage'));
const PrivacyPage = lazy(() => import('./pages/legal/PrivacyPage'));
const DeveloperFormatsPage = lazy(() => import('./pages/DeveloperFormatsPage'));


// Loading fallback for lazy pages
function PageLoader() {
  return (
    <div className="loading-screen" style={{ minHeight: '300px' }}>
      <div className="spinner" style={{ margin: '0 auto 1rem' }} />
      <p className="text-muted">Cargando página...</p>
    </div>
  );
}

// Protected route wrapper
function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-screen" style={{ minHeight: '300px' }}>
        <div className="spinner" style={{ margin: '0 auto 1rem' }} />
        <p className="text-muted">Verificando sesión...</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

// Public route wrapper (redirects if already logged in)
function PublicRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="loading-screen" style={{ minHeight: '300px' }}>
        <div className="spinner" style={{ margin: '0 auto 1rem' }} />
        <p className="text-muted">Cargando...</p>
      </div>
    );
  }

  if (user) {
    return <Navigate to="/" replace />;
  }

  return children;
}

function AppRoutes() {
  const { recovering } = useAuth();
  const { pathname, hash, search } = useLocation();
  const hashParams = new URLSearchParams(hash.slice(1));
  const query = new URLSearchParams(search);
  const expired = hashParams.get('error_code') === 'otp_expired' || query.get('error_code') === 'otp_expired';
  if (pathname !== '/reset-password' && (recovering || expired)) {
    return <Navigate to={expired ? '/reset-password?error_code=otp_expired' : '/reset-password'} replace />;
  }
  return (
    <Routes>
      <Route path="/" element={<ProtectedRoute><AppLayout><Suspense fallback={<PageLoader />}><PortfolioPage /></Suspense></AppLayout></ProtectedRoute>} />

      {/* Public routes */}
      <Route
        path="/login"
        element={
          <PublicRoute>
            <LoginPage />
          </PublicRoute>
        }
      />
      <Route path="/terminos" element={<Suspense fallback={<PageLoader />}><TermsPage /></Suspense>} />
      <Route path="/privacidad" element={<Suspense fallback={<PageLoader />}><PrivacyPage /></Suspense>} />
      <Route path="/reset-password" element={<Suspense fallback={<PageLoader />}><ResetPasswordPage /></Suspense>} />

      {/* Protected routes */}
      <Route
        path="/*"
        element={
          <ProtectedRoute>
            <AppLayout>
              <Suspense fallback={<PageLoader />}>
                <Routes>
                  <Route path="dashboard" element={<DashboardPage />} />
                  <Route path="reconcile" element={<ReconcilePage />} />
                  <Route path="upload" element={<UploadPage />} />
                  <Route path="batch-review" element={<BatchReviewPage />} />
                  <Route path="invoices" element={<InvoicesPage />} />
                  <Route path="invoices/:id" element={<InvoiceDetailPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="settings" element={<SettingsPage />} />
                  <Route path="developer/formats" element={<DeveloperFormatsPage />} />
                </Routes>
              </Suspense>
            </AppLayout>
          </ProtectedRoute>
        }
      />

      {/* Redirect unknown routes */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <CompanyProvider><ToastProvider>
            <AppRoutes />
          </ToastProvider></CompanyProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
