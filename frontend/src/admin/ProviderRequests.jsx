import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, searchPath, useResource } from '../public/data.js';
import { Feedback, Table, dateLabel, providerStates } from './common.jsx';

const endpoint = '/admin/provider-requests';
const filters = {
  PENDING: 'Pendientes',
  APPROVED: 'Aprobadas',
  REJECTED: 'Rechazadas',
  all: 'Todas',
};

export default function ProviderRequests() {
  const [params, setParams] = useSearchParams();
  const chosenState = params.get('state');
  const state = Object.hasOwn(filters, chosenState) ? chosenState : 'PENDING';
  const query = (params.get('q') ?? '').slice(0, 100);
  const page = Math.min(100_000, Math.max(1, Number.parseInt(params.get('page'), 10) || 1));
  const [revision, setRevision] = useState(0);
  const request = useResource(searchPath(endpoint, { state, q: query, page }), revision, true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({});
  const data = request.data?.data ?? [];
  const count = request.data?.meta;

  useEffect(() => {
    if (!count) return;
    const lastPage = Math.max(1, count.pages);
    if (count.page > lastPage) setParams({ state, q: query, page: String(lastPage) }, { replace: true });
  }, [count, state, query, setParams]);

  function search(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setParams({ state: form.get('state'), q: form.get('q').trim() });
  }

  async function decide(id, state, reason) {
    if (busy) return false;
    setBusy(true);
    setFeedback({});
    try {
      await api(endpoint + '/' + id, { method: 'PATCH', body: { state, reason } });
      setFeedback({ message: state === 'APPROVED' ? 'Solicitud aprobada.' : 'Solicitud rechazada.' });
      setRevision(value => value + 1);
      return true;
    } catch (error) {
      setFeedback({ error: error.message });
      if (error.status === 409) setRevision(value => value + 1);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function goToPage(value) {
    setParams({ state, q: query, page: String(value) });
  }

  return <>
    <form className="actions panel-card dashboard-search" key={state + '|' + query} onSubmit={search}>
      <label className="field">Estado<select name="state" defaultValue={state}>
        {Object.entries(filters).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label className="field">Buscar<input type="search" name="q" maxLength={100} defaultValue={query} placeholder="Nombre o correo" /></label>
      <button className="btn primary">Buscar</button>
      <button className="btn ghost" type="button" onClick={event => {
        const fields = event.currentTarget.form.elements;
        fields.namedItem('q').value = '';
        fields.namedItem('state').value = 'PENDING';
        setParams({});
      }}>Limpiar</button>
      {count && <span className="muted">{count.total} resultados</span>}
    </form>
    <Feedback error={request.error?.message || feedback.error} message={feedback.message} loading={request.loading} />
    {request.data && <section className="panel-card dashboard-section">
      <Table labels={['Cuenta', 'Solicitud', 'Estado', 'Decisión']} empty={!data.length}>
        {data.map(row => <ProviderRequestRow key={row.id} row={row} busy={busy} decide={decide} />)}
      </Table>
    </section>}
    {count?.pages > 1 && <nav className="actions" aria-label="Páginas">
      {count.page > 1 && <button className="btn" onClick={() => goToPage(count.page - 1)}>Anterior</button>}
      <span>Página {count.page} de {count.pages}</span>
      {count.page < count.pages && <button className="btn" onClick={() => goToPage(count.page + 1)}>Siguiente</button>}
    </nav>}
  </>;
}

function ProviderRequestRow({ row, busy, decide }) {
  const [rejecting, setRejecting] = useState(false);
  const canApprove = row.user.state === 'active' && row.user.role_code === 'CLIENT';
  return <tr>
    <td><strong>{row.user.name}</strong><p className="muted">{row.user.email}</p>
      {row.user.state === 'suspended' && <p className="muted">Cuenta suspendida</p>}
    </td>
    <td>{dateLabel(row.requested_at)}</td>
    <td><span className="badge">{providerStates[row.state]}</span></td>
    <td>{row.state === 'PENDING' ? (
      rejecting ? <form className="inline-form" onSubmit={async event => {
        event.preventDefault();
        const reason = new FormData(event.currentTarget).get('reason').trim();
        if (await decide(row.id, 'REJECTED', reason)) setRejecting(false);
      }}>
        <label className="field">Motivo del rechazo (opcional)<textarea name="reason" rows={2} maxLength={500} /></label>
        <button className="btn small ghost danger" disabled={busy}>Confirmar rechazo</button>
        <button className="btn small ghost" type="button" onClick={() => setRejecting(false)} disabled={busy}>Cancelar</button>
      </form> : <div className="actions">
        <button className="btn primary small" type="button" disabled={busy || !canApprove}
          onClick={() => decide(row.id, 'APPROVED')}>Aprobar</button>
        <button className="btn ghost small danger" type="button" disabled={busy} onClick={() => setRejecting(true)}>Rechazar</button>
      </div>
    ) : <>
      {row.decided_at && <p>{dateLabel(row.decided_at)}{row.reviewer?.name ? ' · ' + row.reviewer.name : ''}</p>}
      {row.reason && <p className="muted dashboard-preserve-lines">{row.reason}</p>}
    </>}</td>
  </tr>;
}
