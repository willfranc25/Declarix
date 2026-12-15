import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../components/ui/Toast';
import Icon from '../components/ui/Icon';

/**
 * Página de destino del enlace "restablecer contraseña" enviado por email.
 * Supabase autentica al usuario con el token del enlace (detectSessionInUrl)
 * y lo redirige aquí; esta página solo pide la contraseña nueva.
 */
export default function ResetPasswordPage() {
  const { user, loading: checkingSession, updatePassword, resetPassword } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();
  const { hash, search, state } = useLocation();
  const hasLinkError = [search, hash.slice(1)].some(value => {
    const params = new URLSearchParams(value);
    return params.has('error') || params.has('error_code') || params.has('error_description');
  });

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState(state?.email ?? '');
  const [sent, setSent] = useState(false);

  async function sendLink(event) {
    event.preventDefault();
    setError('');
    setSent(false);
    setLoading(true);
    try {
      const result = await resetPassword(email.trim());
      if (result.error) throw result.error;
      setSent(true);
    } catch {
      setError('No se pudo pedir un enlace nuevo. Espera un momento e inténtalo otra vez.');
    } finally {
      setLoading(false);
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setLoading(true);
    try {
      const result = await updatePassword(password);
      if (result.error) {
        setError(result.error.message);
        return;
      }
      addToast('Contraseña actualizada correctamente.', 'success');
      navigate('/', { replace: true });
    } catch {
      setError('No se pudo guardar la contraseña. Inténtalo otra vez.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="space-y-6 animate-fade-in" style={{ maxWidth: 480, margin: '2rem auto', padding: '0 1rem' }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Restablecer contraseña</h1>
        </div>
      </div>

      {checkingSession ? <p role="status">Verificando sesión…</p> : !user || hasLinkError ? (
        <form className="card space-y-4" onSubmit={sendLink}>
          <p>{hasLinkError ? 'El enlace venció o ya se usó. Pide uno nuevo.' : 'Escribe tu correo para recibir un enlace de recuperación.'}</p>
          <label className="form-label" htmlFor="recovery-email">Correo electrónico</label>
          <input id="recovery-email" className="form-input" type="email" autoComplete="email" required
            value={email} onChange={event => setEmail(event.target.value)} />
          <button type="submit" className="btn btn-primary w-full" disabled={loading}>
            {loading ? 'Enviando…' : 'Enviar enlace de recuperación'}
          </button>
          {sent && <p role="status">Si el correo corresponde a un acceso existente, recibirás un enlace nuevo.</p>}
          {error && <p role="alert">{error}</p>}
          <Link to="/login">Volver a iniciar sesión</Link>
        </form>
      ) : <form className="card space-y-4" onSubmit={handleSubmit}>
        {error && (
          <div className="alert alert-danger" role="alert">
            <Icon name="alert" size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>{error}</div>
          </div>
        )}

        <div className="form-group">
          <label className="form-label" htmlFor="new-password">Contraseña nueva</label>
          <div className="flex gap-2">
            <input
              id="new-password"
              className="form-input"
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
              autoComplete="new-password"
              autoFocus
              style={{ flex: 1, minHeight: '44px' }}
            />
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setShowPassword(!showPassword)}
              title={showPassword ? 'Ocultar' : 'Mostrar'}
              style={{ minHeight: '44px', width: '44px' }}
            >
              <Icon name={showPassword ? 'eye-off' : 'eye'} size={18} />
            </button>
          </div>
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="confirm-password">Repite la contraseña</label>
          <input
            id="confirm-password"
            className="form-input"
            type={showPassword ? 'text' : 'password'}
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            minLength={6}
            required
            autoComplete="new-password"
            style={{ minHeight: '44px' }}
          />
        </div>

        <button type="submit" className="btn btn-primary w-full" disabled={loading} style={{ minHeight: '44px' }}>
          {loading ? <><div className="spinner" /> Guardando...</> : 'Guardar contraseña nueva'}
        </button>
      </form>}
    </main>
  );
}
