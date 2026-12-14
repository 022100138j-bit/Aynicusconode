import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PanelShell, providerRequestLink, providerStates } from '../admin/common.jsx';
import { api, dateLabel, localReturn, publicationLink, searchPath, useResource } from './data.js';
import { Icon } from './Icon.jsx';
import { Loading } from './listing.jsx';
import { AssetImage, Notice, usePageTitle, usePublicSession } from './PublicUI.jsx';

const oauthErrors = {
  google_no_disponible: 'El acceso con Google requiere una configuración adicional.',
  google_cancelado: 'El acceso con Google se canceló.',
  google_expirado: 'La solicitud de Google caducó. Inténtalo de nuevo.',
  google_correo_existente: 'Ya existe una cuenta con este correo. Ingresa con tu contraseña y vincula Google desde Mi perfil.',
  google_ya_vinculado: 'Esta cuenta de Google ya está vinculada.',
  google_cuenta_suspendida: 'La cuenta está suspendida.',
  google_sesion_requerida: 'Ingresa para vincular tu cuenta con Google.',
  google_error: 'No se pudo completar el acceso con Google. Inténtalo de nuevo.',
};

function oauthMessage(code) {
  return Object.hasOwn(oauthErrors, code) ? oauthErrors[code] : oauthErrors.google_error;
}

const forms = {
  login: ['Ingresar', 'Bienvenido a Ayni Cusco', 'Ingresa para guardar tus planes y administrar tu cuenta.', '/auth/login', 'Ingresar'],
  register: ['Crear cuenta', 'Crea tu cuenta', 'Encuentra servicios en Cusco o solicita permiso para publicar los de tu empresa.', '/auth/register', 'Crear mi cuenta'],
  forgot: ['Recuperar acceso', 'Recuperar contraseña', 'Te enviaremos un enlace válido durante 30 minutos. Si te registraste con Google, utiliza Continuar con Google.', '/auth/forgot-password', 'Enviar enlace'],
  reset: ['Restablecer contraseña', 'Nueva contraseña', '', '/auth/reset-password', 'Guardar contraseña'],
};

export function Auth({ mode }) {
  const [title, heading, description, endpoint, submitLabel] = forms[mode];
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const { user } = usePublicSession();
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(null);
  const requestedReturn = search.get('return') ?? search.get('next');
  const target = localReturn(requestedReturn);
  const returnTo = /^\/(ingresar|registro|recuperar|restablecer)(?:[/?#]|$)/i.test(target) ? '/panel' : target;
  const redirectQuery = requestedReturn ? { return: returnTo } : {};
  const token = search.get('token') ?? '';
  const oauthError = search.get('error') || search.get('oauth_error');
  const login = mode === 'login';
  const register = mode === 'register';
  const forgot = mode === 'forgot';
  const reset = mode === 'reset';
  const validToken = /^[a-f0-9]{64}$/.test(token);
  usePageTitle(title);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    if (!login && !forgot && body.password !== body.password_confirmation) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    if (reset) body.token = token;
    setPending(true);
    setError(null);
    try {
      await api(endpoint, { method: 'POST', body });
      if (login || register) {
        window.dispatchEvent(new Event('ayni:session-changed'));
        const requestedProvider = register && body.role === 'organizador';
        navigate(requestedProvider && !requestedReturn ? providerRequestLink : returnTo, { replace: true });
      } else if (forgot) {
        setSent(true);
      } else {
        navigate(searchPath('/ingresar', { reset: 'ok' }), { replace: true });
      }
    } catch (exception) {
      setError(exception);
    } finally {
      setPending(false);
    }
  }

  if (user && !oauthError && (login || register)) return <Navigate replace to={returnTo} />;

  return (
    <div className="auth-wrap">
      <section className="auth-card">
        <h1>{heading}</h1>
        <Notice error={error || (oauthError && oauthMessage(oauthError))}>
          {login && search.get('reset') === 'ok' && 'Contraseña actualizada. Ingresa con tu nueva contraseña.'}
        </Notice>
        {!sent && description && <p className="muted">{description}</p>}
        {(login || register) && (
          <>
            <a className="btn ghost" href={searchPath('/api/auth/google', redirectQuery)}><Icon name="user" />{login ? 'Continuar con Google' : 'Registrarme con Google'}</a>
            <p className="muted">{login ? 'Puedes ingresar con tu cuenta de Google.' : 'Si te registras con Google, puedes solicitar el permiso de proveedor desde Mi perfil.'}</p>
            <div className="divider">{login ? 'o ingresa con tu correo' : 'o regístrate con correo'}</div>
          </>
        )}
        {sent ? <Notice>Si existe una cuenta con contraseña para ese correo, recibirás un enlace de recuperación. Revisa también tu carpeta de spam.</Notice>
          : reset && !validToken ? <p>El enlace no es válido o ha caducado.</p>
          : (
            <form onSubmit={submit}>
              {register && <label className="field">Nombre<input name="name" required minLength={2} maxLength={150} autoComplete="name" /></label>}
              {!reset && <label className="field">Correo electrónico<input type="email" name="email" required maxLength={190} autoComplete="email" /></label>}
              {register && (
                <label className="field">Tipo de cuenta
                  <select name="role">
                    <option value="usuario">Usuario — explora y guarda favoritos</option>
                    <option value="organizador">Solicitar permiso de proveedor</option>
                  </select>
                </label>
              )}
              {!forgot && (
                <label className="field">{reset ? 'Nueva contraseña' : 'Contraseña'}
                  <input type="password" name="password" autoComplete={login ? 'current-password' : 'new-password'} required minLength={login ? undefined : 10} maxLength={login ? 128 : 72} />
                  {register && <small>Entre 10 y 72 caracteres.</small>}
                </label>
              )}
              {(register || reset) && <label className="field">Repite la contraseña<input type="password" name="password_confirmation" required minLength={10} maxLength={72} autoComplete="new-password" /></label>}
              <button className="btn primary" type="submit" disabled={pending}>{submitLabel}</button>
            </form>
          )}
        {login && <><p><Link to="/recuperar">Olvidé mi contraseña</Link></p><p>¿Aún no tienes cuenta? <Link to={searchPath('/registro', redirectQuery)}>Regístrate</Link></p></>}
        {register && <p>¿Ya tienes cuenta? <Link to={searchPath('/ingresar', redirectQuery)}>Ingresar</Link></p>}
        {forgot && <p><Link to="/ingresar">Volver a ingresar</Link></p>}
        {reset && (!validToken || error) && <Link className="btn ghost" to="/recuperar">Solicitar otro enlace</Link>}
      </section>
    </div>
  );
}

function ProfileInfo({ user, profileUpdated }) {
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [changing, setChanging] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState(null);
  const organizer = user.role !== 'usuario';

  async function save(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (!fields.get('avatar')?.size) fields.delete('avatar');
    setSaving(true);
    setFeedback(null);
    try {
      const profile = await api('/me', { method: 'PATCH', body: fields });
      profileUpdated(profile);
      setFeedback({ message: 'Tu perfil se actualizó.' });
    } catch (error) {
      setFeedback({ error });
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    if (body.password !== body.password_confirmation) {
      setPasswordFeedback({ error: 'Las contraseñas no coinciden.' });
      return;
    }
    setSavingPassword(true);
    setPasswordFeedback(null);
    try {
      await api('/me/password', { method: 'POST', body });
      form.reset();
      setChanging(false);
      setPasswordFeedback({ message: 'Tu contraseña se actualizó.' });
    } catch (error) {
      setPasswordFeedback({ error });
    } finally {
      setSavingPassword(false);
    }
  }

  return (
    <section className="panel-card">
      <div className="profile-cover" />
      <div className="actions">
        {user.avatar
          ? <AssetImage className="avatar large" src={user.avatar} alt="Foto de perfil" />
          : <span className="avatar large">{Array.from(user.name ?? '?')[0].toLocaleUpperCase('es')}</span>}
        <div><h2>{user.name}</h2><span className="badge">{user.role[0].toUpperCase() + user.role.slice(1)}</span><p className="muted">{user.district ? user.district + ', ' : ''}Perú</p></div>
      </div>
      <h2>Datos personales</h2>
      <Notice error={feedback?.error}>{feedback?.message}</Notice>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="field">Nombre completo<input name="name" maxLength={150} required defaultValue={user.name} autoComplete="name" /></label>
          <label className="field">Distrito<input name="district" maxLength={100} required defaultValue={user.district ?? ''} /></label>
          <label className="field">Correo electrónico<input type="email" value={user.email} readOnly /><small className="muted">El correo identifica tu cuenta.</small></label>
          <label className="field">Teléfono (opcional)<input name="phone" type="tel" maxLength={25} defaultValue={user.phone ?? ''} autoComplete="tel" /></label>
          <label className="field">Foto de perfil<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp" /><small className="muted">JPG, PNG o WebP. Máximo 5 MB.</small></label>
          {organizer && (
            <>
              <label className="field">Nombre público de organizador<input name="public_name" maxLength={150} defaultValue={user.public_name ?? ''} /></label>
              <label className="field">WhatsApp del perfil<input name="whatsapp" maxLength={25} type="tel" defaultValue={user.whatsapp ?? ''} /><small className="muted">Configura el número del micrositio desde Empresas.</small></label>
              <label className="field">Descripción pública<textarea name="bio" maxLength={3000} rows={4} defaultValue={user.bio ?? ''} /></label>
            </>
          )}
        </div>
        <p className="muted">{organizer ? 'Tu nombre público, foto y descripción aparecen en tu perfil. Tu correo y teléfono personal son privados.' : 'Tu correo y teléfono son privados. Tu nombre y foto se muestran cuando comentas.'}</p>
        <button className="btn primary" type="submit" disabled={saving}>Guardar cambios</button>
      </form>
      <hr />
      <h3>Acceso y seguridad</h3>
      <p>{user.google_linked ? 'Tu cuenta está vinculada con Google.' : 'Tu cuenta utiliza correo y contraseña.'}</p>
      <p className="muted">Para comentar debes iniciar sesión con Google en esta sesión.</p>
      <div className="actions">
        <a className="btn ghost" href={searchPath('/api/auth/google', { mode: user.google_linked ? undefined : 'link', return: '/mi-perfil' })}><Icon name="user" />{user.google_linked ? 'Continuar con Google' : 'Vincular Google y comentar'}</a>
        {user.has_password && <button type="button" className="btn ghost" onClick={() => setChanging(value => !value)} aria-expanded={changing} aria-controls="profile-password">Cambiar contraseña</button>}
      </div>
      <Notice error={passwordFeedback?.error}>{passwordFeedback?.message}</Notice>
      {changing && (
        <form className="profile-security-form" id="profile-password" onSubmit={changePassword}>
          <div className="form-grid">
            <label className="field">Contraseña actual<input name="current_password" type="password" required maxLength={128} autoComplete="current-password" /></label>
            <label className="field">Nueva contraseña<input name="password" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /></label>
            <label className="field">Repite la contraseña<input name="password_confirmation" type="password" required minLength={10} maxLength={72} autoComplete="new-password" /></label>
          </div>
          <button className="btn primary" disabled={savingPassword}>Actualizar contraseña</button>
        </form>
      )}
    </section>
  );
}

const providerEndpoint = '/me/provider-request';

function ProviderRequestCard({ user, profileUpdated }) {
  const { hash } = useLocation();
  const card = useRef(null);
  const resource = useResource(providerEndpoint);
  const [latest, setLatest] = useState(undefined);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const request = latest === undefined ? resource.data : latest;
  const failure = error || (latest === undefined ? resource.error : null);
  const loading = latest === undefined && resource.loading;
  const isProvider = user.role === 'organizador';
  const isPending = request?.state === 'PENDING';
  const isRejected = request?.state === 'REJECTED';
  const wasRevoked = request?.state === 'APPROVED' && !isProvider;
  const visible = Boolean(request) || !isProvider;

  useEffect(() => {
    if (!visible || hash !== '#solicitud-proveedor') return;
    const frame = requestAnimationFrame(() => {
      card.current?.focus({ preventScroll: true });
      card.current?.scrollIntoView({ block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, hash]);

  async function update(send) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await api(providerEndpoint, { method: send ? 'POST' : 'GET' });
      if (next?.state === 'APPROVED') profileUpdated(await api('/me'));
      setLatest(next);
    } catch (error) {
      setError(error);
    } finally {
      setBusy(false);
    }
  }

  if (!visible) return null;
  return (
    <section className="panel-card" id="solicitud-proveedor" tabIndex={-1} ref={card} aria-labelledby="solicitud-proveedor-titulo">
      <h2 id="solicitud-proveedor-titulo">Permiso de proveedor</h2>
      <Notice error={failure} />
      {loading && <Loading />}
      {request && <div aria-live="polite">
        <p><span className="badge">{providerStates[request.state]}</span></p>
        <p className="muted">Enviada el {dateLabel(request.requested_at)}</p>
        {request.decided_at && <p className="muted">Revisada el {dateLabel(request.decided_at)}</p>}
        {isRejected && request.reason && <p className="dashboard-preserve-lines">{request.reason}</p>}
      </div>}
      {isProvider && <><p>Ya puedes gestionar tus empresas y publicar los servicios de cada micrositio.</p><Link className="btn" to="/panel/empresas">Gestionar mis empresas</Link></>}
      {isPending && <p>La administración revisará tu solicitud.</p>}
      {isRejected && <p>Tu cuenta sigue activa como usuario. Puedes enviar otra solicitud.</p>}
      {wasRevoked && <p>El permiso anterior se revocó. Puedes enviar otra solicitud.</p>}
      {!request && !isProvider && !loading && !failure && <p>Solicita permiso para gestionar tus empresas y publicar servicios desde sus micrositios.</p>}
      {!loading && !isProvider && (isPending || failure
        ? <button className="btn ghost" type="button" disabled={busy} onClick={() => update(false)}>Actualizar estado</button>
        : <button className="btn primary" type="button" disabled={busy} onClick={() => update(true)}>
          {isRejected || wasRevoked ? 'Volver a solicitar' : 'Solicitar permiso'}
        </button>)}
    </section>
  );
}

export function OwnProfile() {
  const { user, session, favoriteRows, favorites } = usePublicSession();
  const location = useLocation();
  const [search] = useSearchParams();
  const profile = useResource(user ? '/me' : null);
  const [updated, setUpdated] = useState(null);
  usePageTitle('Mi perfil');
  if (session.loading || profile.loading) return <main className="container section"><Loading /></main>;
  if (session.error || profile.error) return <main className="container section"><Notice error={session.error || profile.error} /></main>;
  if (!user) return <Navigate replace to={searchPath('/ingresar', {
    return: location.pathname, error: search.get('error') ?? search.get('oauth_error'),
  })} />;

  const current = { ...user, ...profile.data, ...updated };
  const serviceCount = favoriteRows.length;
  const updateProfile = value => setUpdated(previous => ({ ...previous, ...value }));

  return (
    <PanelShell user={current} title="Mi perfil" active="account">
      {(search.has('error') || search.has('oauth_error')) && <Notice error={oauthMessage(search.get('error') ?? search.get('oauth_error'))} />}
      <div className="page-heading"><div><h1>Mi perfil</h1><p className="muted">Tus datos y tus planes favoritos en Cusco.</p></div></div>
      <div className="grid grid-2">
        <ProfileInfo user={current} profileUpdated={updateProfile} />
        <aside>
          <section className="panel-card">
            <div className="page-heading"><h2>Mis favoritos</h2><Link to="/favoritos">Ver todos →</Link></div>
            <div className="stats"><div className="stat"><span>Servicios</span><strong>{serviceCount}</strong></div></div>
            {favorites.error && <Notice error={favorites.error} />}
            {!favorites.error && !favoriteRows.length && <p className="empty">Guarda servicios con el corazón para encontrarlos aquí.</p>}
            <div className="profile-favorites-cards">
              {favoriteRows.slice(0, 2).map(p => {
                const href = p.archived ? null : publicationLink(p);
                return <article className="panel-card" key={(p.origin || 'legacy') + ':' + p.id}>
                  <AssetImage className="dashboard-cover" src={p.image} alt={p.title} />
                  <h3>{p.title}</h3>
                  {href && <Link className="btn small" to={href}>Ver servicio <Icon name="external" /></Link>}
                  {p.archived && <span className="badge">Histórico</span>}
                </article>;
              })}
            </div>
          </section>
          {current.role !== 'administrador' && <ProviderRequestCard key={current.id} user={current} profileUpdated={updateProfile} />}
          {current.role === 'organizador' && (
            <section className="panel-card">
              <h3>Tu perfil público</h3><p>Comparte tu trayectoria y tu información profesional.</p>
              <Link className="btn" to={'/perfil/' + current.id}>Ver mi perfil <Icon name="external" /></Link>
            </section>
          )}
        </aside>
      </div>
    </PanelShell>
  );
}
