import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import bcrypt from 'bcryptjs';

const database = process.env.TEST_DATABASE_URL;
if (!database || !/^\/ayni_cusco_v2_test(?:_[a-z0-9]+)*$/.test(new URL(database).pathname)) {
  throw new Error('TEST_DATABASE_URL debe apuntar a una base de pruebas ayni_cusco_v2_test.');
}
process.env.DATABASE_URL = database;
const { prisma, roleId, discardImages } = await import('../src/core.js');
const password = 'Una contraseña de prueba 73!';
const suffix = randomUUID().slice(0, 8);
const emailOf = (kind) => kind + '-' + suffix + '@example.invalid';
const providerName = 'Proveedor de prueba ' + suffix;
const fixtures = new Set();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==', 'base64');

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function startApi(port) {
  const origin = 'http://127.0.0.1:' + port;
  const processApi = spawn(process.execPath, ['src/server.js'], {
    env: { ...process.env, DATABASE_URL: database, PORT: String(port), HOST: '127.0.0.1', APP_ORIGIN: origin },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let diagnostics = '';
  processApi.stderr.setEncoding('utf8');
  processApi.stderr.on('data', (chunk) => { diagnostics += chunk; });
  for (let attempt = 0; attempt < 75; attempt += 1) {
    if (processApi.exitCode !== null) break;
    try {
      const response = await fetch(origin + '/api/health', { signal: AbortSignal.timeout(500) });
      if (response.ok) return { processApi, origin };
    } catch {}
    await delay(100);
  }
  processApi.kill();
  throw new Error('La API de pruebas no inició. ' + diagnostics);
}

async function stopApi(api) {
  if (!api || api.processApi.exitCode !== null || api.processApi.signalCode !== null) return;
  const exited = once(api.processApi, 'exit');
  api.processApi.kill();
  await exited;
}

function client(origin) {
  let cookie = '';
  return async (path, { method = 'GET', body, status = 200, headers = {}, keepCookies = true } = {}) => {
    const isForm = body instanceof FormData;
    const res = await fetch(origin + '/api' + path, {
      method, redirect: 'manual', headers: {
        ...(cookie && { Cookie: cookie }),
        ...(body && !isForm && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      body: isForm || body === undefined ? body : JSON.stringify(body),
    });
    const raw = await res.text();
    const context = method + ' ' + path + ' ' + raw.slice(0, 500);
    if (Array.isArray(status)) assert.ok(status.includes(res.status), context);
    else assert.equal(res.status, status, context);
    if (keepCookies) {
      const session = res.headers.getSetCookie().find((value) => value.startsWith('ayni_v2_session='));
      if (session) cookie = session.split(';')[0];
    }
    const json = res.headers.get('content-type')?.includes('application/json') && raw ? JSON.parse(raw) : {};
    return { ...json, response: res };
  };
}

function form(values, attachments = []) {
  const payload = new FormData();
  for (const [key, value] of Object.entries(values)) payload.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  for (const key of attachments) payload.append(key, new Blob([png], { type: 'image/png' }), 'imagen.png');
  return payload;
}

const request = (method, body, status) => ({ method, body, status });
async function register(api, kind, role, expectedRole = role) {
  const session = client(api.origin);
  const { data } = await session('/auth/register', request('POST', {
    name: role === 'PROVIDER' ? providerName : 'Cliente de prueba',
    email: emailOf(kind), role, password, password_confirmation: password,
  }, 201));
  fixtures.add(BigInt(data.id));
  assert.equal(data.role_code, expectedRole);
  assert.equal(data.auth_method, 'local');
  assert.equal((await session('/auth/me')).data.id, data.id);
  return { session, data };
}

let api;
try {
  await test('API y persistencia de Ayni Cusco con MariaDB real', async (t) => {
    const port = await availablePort();
    api = await startApi(port);

    const preflight = (origin) => fetch(api.origin + '/api/companies', {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization, content-type',
      },
    });
    const allowed = await preflight(api.origin);
    assert.equal(allowed.status, 204);
    assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), api.origin);
    assert.equal(allowed.headers.get('Access-Control-Allow-Credentials'), 'true');
    const denied = await preflight('https://origin.example.invalid');
    assert.equal(denied.headers.get('Access-Control-Allow-Origin'), null);
    const visitor = client(api.origin);
    const eventCategory = await prisma.category.findFirst({ where: { kind: 'event' } });
    await visitor('/categories?kind=event', { status: 404 });
    const { data: serviceCategories } = await visitor('/categories?kind=service');
    assert.ok(eventCategory && serviceCategories.length, 'Ejecuta el seed de la base de pruebas.');

    const account = await prisma.user.create({ data: {
      role_id: await roleId('ADMIN'), name: 'Administración de prueba',
      email: emailOf('admin'), password_hash: await bcrypt.hash(password, 12),
    } });
    fixtures.add(account.id);
    const admin = client(api.origin);
    const { data: administrator } = await admin('/auth/login?bearer=1', request('POST', { email: account.email, password }, 200));
    assert.equal(administrator.role_code, 'ADMIN');
    assert.match(administrator.token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
    assert.equal((await visitor('/auth/me', {
      headers: { Authorization: 'Bearer ' + administrator.token }, keepCookies: false,
    })).data.id, String(account.id));
    const [header, payload, signature] = administrator.token.split('.');
    const invalidToken = [header, payload, (signature.startsWith('A') ? 'B' : 'A') + signature.slice(1)].join('.');
    assert.equal((await visitor('/auth/me', {
      headers: { Authorization: 'Bearer ' + invalidToken }, keepCookies: false,
    })).data, null);
    await visitor('/auth/login', {
      method: 'POST', body: { email: account.email, password }, headers: { Origin: 'https://example.org' }, status: 403,
    });
    const { session: owner, data: provider } = await register(api, 'owner', 'PROVIDER', 'CLIENT');
    const { session: stranger, data: otherProvider } = await register(api, 'stranger', 'CLIENT');
    const { session: customer, data: customerData } = await register(api, 'customer', 'CLIENT');
    await visitor('/admin/summary', { status: 401 });
    await owner('/admin/summary', { status: 403 });
    assert.ok((await admin('/admin/summary')).data.users >= 4);

    await t.test('administración de categorías y subcategorías', async () => {
      const categoryPath = '/admin/categories';
      const subcategoryPath = '/admin/subcategories';
      const name = 'Categoría de prueba ' + suffix;
      const category = (await admin(categoryPath, request('POST', form({ name, sort_order: 30 }), 201))).data;
      const categoryItem = categoryPath + '/' + category.id;
      let subcategory;
      let archived;

      try {
        const changedName = name + ' actualizada';
        const edited = (await admin(categoryItem, request('PATCH', form({ name: changedName, sort_order: 31 }), 200))).data;
        assert.equal(edited.name, changedName);
        assert.equal(edited.sort_order, 31);

        subcategory = (await admin(subcategoryPath, request('POST', {
          category_id: category.id, name: 'Subcategoría de prueba ' + suffix, sort_order: 1,
        }, 201))).data;
        const subcategoryItem = subcategoryPath + '/' + subcategory.id;
        const subcategoryName = 'Subcategoría actualizada ' + suffix;
        const saved = (await admin(subcategoryItem, request('PATCH', { name: subcategoryName, sort_order: 2 }, 200))).data;
        assert.equal(saved.name, subcategoryName);
        assert.equal(saved.category_id, category.id);
        const listed = (await admin(categoryPath)).data.find((row) => row.id === category.id);
        assert.equal(listed.subcategories[0].id, subcategory.id);
        assert.equal(listed.subcategories[0].sort_order, 2);

        await owner(categoryItem, request('DELETE', undefined, 403));
        await visitor(subcategoryItem, request('DELETE', undefined, 401));
        await admin(categoryPath + '/' + eventCategory.id, request('DELETE', undefined, 404));
        await admin(categoryItem, request('DELETE', undefined, 409));

        archived = await prisma.publication.create({ data: {
          user_id: account.id, kind: 'service', category_id: category.id, subcategory_id: subcategory.id,
          title: 'Servicio histórico de prueba ' + suffix, description: 'Protección de la categoría histórica.', state: 'draft',
        } });
        await admin(subcategoryItem, request('DELETE', undefined, 409));
        await prisma.publication.delete({ where: { id: archived.id } });
        archived = null;

        await admin(subcategoryItem, request('DELETE', undefined, 204));
        await admin(categoryItem, request('DELETE', undefined, 204));
        assert.ok((await admin(categoryPath)).data.every((row) => row.id !== category.id));
      } finally {
        if (archived) await prisma.publication.deleteMany({ where: { id: archived.id } });
        if (subcategory) await prisma.subcategory.deleteMany({ where: { id: subcategory.id, category_id: category.id } });
        await prisma.category.deleteMany({ where: { id: category.id, kind: 'service' } });
      }
    });

    await t.test('solicitudes de proveedor, aprobación, rechazo y permisos', async () => {
      const lockedCompany = {
        name: 'Empresa pendiente ' + suffix, description: 'Prueba de permisos de proveedor.',
      };
      const existing = (await owner('/me/provider-request')).data;
      assert.equal(existing.state, 'PENDING');
      assert.equal(existing.user_id, provider.id);
      const duplicate = (await owner('/me/upgrade', request('POST', undefined, 200))).data;
      assert.equal(duplicate.id, existing.id);
      await owner('/companies', request('POST', lockedCompany, 403));
      await owner('/services', request('POST', { title: 'Servicio pendiente' }, 403));
      await owner('/admin/provider-requests', { status: 403 });
      await owner('/admin/provider-requests/' + existing.id, request('PATCH', { state: 'APPROVED' }, 403));
      await admin('/admin/users/' + provider.id, request('PATCH', { role_code: 'PROVIDER' }, 409));
      assert.equal((await owner('/auth/me')).data.role_code, 'CLIENT');

      const pending = (await admin('/admin/provider-requests?state=PENDING&q=' + encodeURIComponent(emailOf('owner')))).data;
      assert.deepEqual(pending.map((entry) => entry.id), [existing.id]);
      const approved = (await admin('/admin/provider-requests/' + existing.id, request('PATCH', { state: 'APPROVED' }, 200))).data;
      assert.equal(approved.user.role_code, 'PROVIDER');
      assert.equal(approved.reviewer.id, String(account.id));
      assert.ok(approved.decided_at);
      assert.equal((await owner('/me/provider-request')).data.state, 'APPROVED');
      assert.equal((await owner('/auth/me')).data.role_code, 'PROVIDER');
      await admin('/admin/provider-requests/' + existing.id, request('PATCH', { state: 'REJECTED' }, 409));

      assert.equal((await customer('/me/provider-request')).data, null);
      const submitted = await Promise.all([
        customer('/me/provider-request', { ...request('POST'), status: [200, 201] }),
        customer('/me/provider-request', { ...request('POST'), status: [200, 201] }),
      ]);
      assert.equal(submitted[0].data.id, submitted[1].data.id);
      assert.equal(submitted.filter(({ response }) => response.status === 201).length, 1);
      const first = submitted[0].data;
      const reason = 'Falta completar la información del proveedor.';
      await admin('/admin/provider-requests/' + first.id, request('PATCH', { state: 'REJECTED', reason }, 200));
      const rejected = (await customer('/me/provider-request')).data;
      assert.equal(rejected.state, 'REJECTED');
      assert.equal(rejected.reason, reason);
      assert.equal((await customer('/auth/me')).data.role_code, 'CLIENT');
      await customer('/companies', request('POST', lockedCompany, 403));
      await customer('/services', request('POST', { title: 'Servicio rechazado' }, 403));

      const retry = (await customer('/me/provider-request', request('POST', undefined, 201))).data;
      assert.notEqual(retry.id, first.id);
      assert.equal(retry.state, 'PENDING');
      const history = (await admin('/admin/provider-requests?state=all&q=' + encodeURIComponent(emailOf('customer')))).data;
      assert.deepEqual(history.map((entry) => entry.state), ['PENDING', 'REJECTED']);
      await admin('/admin/provider-requests/' + retry.id, request('PATCH', { state: 'REJECTED' }, 200));

      const application = (await stranger('/me/provider-request', request('POST', undefined, 201))).data;
      await admin('/admin/provider-requests/' + application.id, request('PATCH', { state: 'APPROVED' }, 200));
      const other = (await stranger('/auth/me')).data;
      assert.equal(other.id, otherProvider.id);
      assert.equal(other.role_code, 'PROVIDER');
    });

    await t.test('retira la agenda y conserva sus registros históricos', async () => {
      const event = await prisma.publication.create({ data: {
        user_id: account.id, kind: 'event', title: 'Evento histórico ' + suffix,
        description: 'Evento anterior al directorio de servicios.', category_id: eventCategory.id,
        starts_at: new Date(Date.now() + 3 * 86400000), state: 'published',
      } });
      const favorite = { user_id: BigInt(customerData.id), publication_id: event.id };
      await prisma.favorite.create({ data: favorite });
      const report = await prisma.report.create({ data: { ...favorite, reason: 'Reporte histórico de evento.' } });
      const eventId = String(event.id);

      await visitor('/eventos', { status: 404 });
      await visitor('/eventos/' + eventId, { status: 404 });
      await visitor('/publications?kind=event', { status: 404 });
      await visitor('/publications/' + eventId, { status: 404 });
      await admin('/publications', request('POST', { kind: 'event', title: event.title }, 404));
      await admin('/publications/' + eventId + '/state', request('PATCH', { state: 'hidden' }, 404));
      await admin('/admin/comments', { status: 404 });
      await admin('/admin/categories/' + eventCategory.id, request('PATCH', { active: false }, 404));
      await admin('/admin/reports/' + report.id, request('PATCH', { state: 'resolved' }, 404));
      assert.ok((await admin('/admin/categories')).data.every((row) => row.kind === 'service'));
      assert.ok((await admin('/admin/publications')).data.every((row) => row.kind === 'service'));
      assert.ok((await admin('/admin/reports')).data.every((row) => row.publication.kind === 'service'));
      assert.equal((await visitor('/users/' + account.id)).data.publications, undefined);
      await customer('/me/favorites/' + eventId, request('PUT', undefined, 404));
      await customer('/me/favorites/' + eventId, request('DELETE', undefined, 200));
      assert.equal((await customer('/me/favorites')).data.some((row) => row.id === eventId), false);
      assert.equal(await prisma.favorite.count({ where: favorite }), 1);
      assert.equal((await prisma.publication.findUnique({ where: { id: event.id } })).state, 'published');
      assert.equal((await prisma.report.findUnique({ where: { id: report.id } })).state, 'open');
    });

    let company;
    let service;
    let historicServiceId;
    let detailPath;
    await t.test('catálogo de micrositios, propiedad, galerías y moderación', async () => {
      const draft = { name: 'Empresa de prueba ' + suffix, description: 'Galería independiente.',
        district: 'Wanchaq', address: 'Cusco', whatsapp: '51999999999' };
      await customer('/companies', request('POST', draft, 403));
      await admin('/companies', request('POST', draft, 403));
      const made = await owner('/companies', request('POST', form(draft, ['logo', 'cover', 'images']), 201));
      company = made.data;
      assert.equal(company.owner_id, provider.id);
      assert.equal(company.images.length, 1);
      await visitor('/microsites/' + company.slug, { status: 404 });
      await stranger('/companies/' + company.id, request('PUT', { state: 'PUBLISHED' }, 403));
      assert.equal(company.latitude, null);
      assert.equal(company.longitude, null);
      const companyPath = '/companies/' + company.id;
      const micrositePath = '/microsites/' + company.slug;
      const location = { latitude: '-13.5166721', longitude: '-71.9789912' };
      const googleMapsUrl = 'https://maps.app.goo.gl/AyniCuscoTest123';
      assert.equal(company.google_maps_url, null);
      await owner(companyPath, request('PUT', { google_maps_url: 'https://example.org/maps' }, 422));
      await owner(companyPath, request('PUT', form({ google_maps_url: googleMapsUrl }), 200));
      await owner(companyPath, request('PUT', { latitude: location.latitude }, 422));
      await owner(companyPath, request('PUT', { latitude: -91, longitude: location.longitude }, 422));
      await stranger(companyPath, request('PUT', location, 403));
      await owner(companyPath, request('PUT', form(location), 200));
      await visitor(micrositePath, { status: 404 });
      await owner(companyPath, request('PUT', { state: 'PUBLISHED' }, 200));
      const located = (await visitor(micrositePath)).data;
      assert.equal(located.latitude, location.latitude);
      assert.equal(located.longitude, location.longitude);
      assert.equal(located.google_maps_url, googleMapsUrl);
      assert.equal(located.address, draft.address);
      await owner(companyPath, request('PUT', form({ latitude: '', longitude: '', google_maps_url: '' }), 200));
      const cleared = (await visitor(micrositePath)).data;
      assert.equal(cleared.google_maps_url, null);
      assert.equal(cleared.address, draft.address);
      assert.equal(cleared.latitude, null);
      assert.equal(cleared.longitude, null);
      const directory = '/companies?view=public&has_services=1&q=';
      const companyQuery = directory + encodeURIComponent(company.name);
      assert.deepEqual((await visitor(companyQuery)).data, []);
      const svc = { title: 'Servicio de prueba ' + suffix, description: 'Descripción de prueba',
        category_id: serviceCategories[0].id, company_id: company.id, price: '119.50', state: 'PUBLISHED' };
      await owner('/services', request('POST', { ...svc, category_id: eventCategory.id }, 422));
      await stranger('/services', request('POST', svc, 403));
      service = (await owner('/services', request('POST', form(svc, ['images', 'images']), 201))).data;
      const [directoryCompany] = (await visitor(companyQuery)).data;
      assert.equal(directoryCompany.id, company.id);
      assert.equal(directoryCompany.logo, company.logo);
      assert.equal(directoryCompany.cover, company.cover);
      const serviceQuery = directory + encodeURIComponent(service.title);
      assert.deepEqual((await visitor(serviceQuery)).data.map((row) => row.id), [company.id]);

      const draftTitle = 'Servicio sin publicar ' + suffix;
      const unpublished = (await owner('/services', request('POST', { ...svc, title: draftTitle, state: 'DRAFT' }, 201))).data;
      assert.deepEqual((await visitor(directory + encodeURIComponent(draftTitle))).data, []);
      await owner('/services/' + unpublished.id, request('DELETE', undefined, 204));

      const catalogCategory = serviceCategories[0];
      const legacy = await prisma.publication.create({ data: {
        user_id: BigInt(provider.id), kind: 'service', title: 'Servicio legado ' + suffix,
        description: 'Una publicación anterior.', category_id: catalogCategory.id,
        district: 'San Sebastián', coverage: 'Cusco', whatsapp: '51900000111',
      } });
      historicServiceId = String(legacy.id);
      await prisma.favorite.create({ data: { user_id: BigInt(customerData.id), publication_id: legacy.id } });
      await visitor('/publications/' + legacy.id, { status: 404 });
      await visitor('/servicios/' + legacy.id, { status: 404 });
      await admin('/publications/' + legacy.id, request('PATCH', { title: 'Cambio histórico' }, 404));
      await admin('/publications/' + legacy.id + '/state', request('PATCH', { state: 'published' }, 404));
      await admin('/publications/' + legacy.id, request('DELETE', undefined, 404));
      const historicFavorite = (await customer('/me/favorites')).data.find((row) => row.id === String(legacy.id));
      assert.equal(historicFavorite.origin, 'legacy');
      assert.equal(historicFavorite.archived, true);

      const list = '/publications?kind=service&q=' + suffix;
      const samePage = await visitor(list + '&page=2&size=1');
      assert.equal(samePage.meta.total, 1);
      assert.equal(samePage.meta.page, 1);
      assert.ok(samePage.meta.districts.includes(company.district));
      const [companyRow] = samePage.data;
      assert.equal(companyRow.id, service.id);
      assert.equal(companyRow.company_name, company.name);
      assert.equal(companyRow.company_slug, company.slug);
      assert.equal(companyRow.slug, service.slug);
      assert.ok(companyRow.image);
      assert.equal(companyRow.images, undefined);
      const category = await visitor('/servicios?q=' + encodeURIComponent(company.name) + '&cat=' + catalogCategory.id);
      assert.deepEqual(category.data.map(({ id }) => id), [service.id]);
      const district = await visitor(list + '&district=' + encodeURIComponent(company.district));
      assert.deepEqual(district.data.map(({ id }) => id), [service.id]);
      assert.equal((await visitor(list + '&district=' + encodeURIComponent(legacy.district))).data.length, 0);
      assert.equal((await visitor(list + '&category_id=' + serviceCategories[1].id)).data.length, 0);

      const another = (await stranger('/companies', request('POST', {
        name: 'Otra empresa ' + suffix, description: 'Prueba del vínculo en la ruta.', state: 'PUBLISHED',
      }, 201))).data;
      const microsite = '/microsites/' + company.slug;
      detailPath = microsite + '/services/' + service.slug;
      const publicDetail = (await visitor(detailPath)).data;
      assert.equal(publicDetail.company_slug, company.slug);
      assert.equal(publicDetail.id, service.id);
      assert.equal(publicDetail.images.length, 2);
      const card = (await visitor(microsite)).data.services[0];
      assert.equal(card.images.length, 1);
      assert.equal(card.image, publicDetail.image);
      await visitor('/microsites/' + another.slug + '/services/' + service.slug, { status: 404 });
      const wa = await visitor(detailPath + '/outbound/whatsapp', { status: 302 });
      assert.match(wa.response.headers.get('location'), /^https:\/\/wa.me\/51999999999\?/);
      assert.equal((await visitor('/services/' + service.id + '/public')).data.slug, service.slug);

      const like = '/me/service-favorites/' + service.id;
      await visitor(like, request('PUT', undefined, 401));
      assert.equal(publicDetail.saved, false);
      for (let index = 0; index < 2; index += 1) {
        assert.equal((await customer(like, request('PUT', undefined, 200))).data.saved, true);
      }
      assert.equal((await customer('/me/service-favorites')).data.filter((row) => row.id === service.id).length, 1);
      assert.equal((await customer(detailPath)).data.saved, true);
      assert.equal((await customer(microsite)).data.services[0].saved, true);
      assert.equal((await stranger(detailPath)).data.saved, false);
      await customer(like, request('DELETE', undefined, 200));
      assert.equal((await customer(microsite)).data.services[0].saved, false);
      assert.equal((await customer(detailPath)).data.saved, false);
      await customer(like, request('PUT', undefined, 200));

      const editedTitle = 'Servicio actualizado ' + suffix;
      await owner('/services/' + service.id, request('PUT', { title: editedTitle, price: '249.90' }, 200));
      for (const row of [
        (await visitor(list)).data.find(({ origin }) => origin === 'company'),
        (await visitor('/microsites/' + company.slug)).data.services[0],
        (await visitor(detailPath)).data,
      ]) {
        assert.equal(row.id, service.id);
        assert.equal(row.title, editedTitle);
        assert.equal(Number(row.price_from ?? row.price), 249.90);
      }

      await owner('/services/' + service.id, request('PUT', { state: 'DRAFT' }, 200));
      assert.equal((await visitor('/microsites/' + company.slug)).data.services.length, 0);
      assert.deepEqual((await visitor(list)).data, []);
      assert.deepEqual((await customer('/me/service-favorites')).data, []);
      await customer(like, request('PUT', undefined, 404));
      await visitor(detailPath, { status: 404 });
      await visitor(detailPath + '/outbound/whatsapp', { status: 404 });
      await owner('/services/' + service.id, request('PUT', { state: 'PUBLISHED', title: svc.title, price: svc.price }, 200));
      assert.equal((await customer(detailPath)).data.saved, true);
      await owner('/services', request('POST', svc, 409));
      await admin('/companies/' + company.id, request('PUT', { name: 'Alteración de datos del propietario' }, 422));
      let page = (await visitor('/microsites/' + company.slug)).data;
      assert.equal(page.services[0].id, service.id);
      assert.equal(Number(page.services[0].price), 119.5);
      assert.equal(page.services[0].images.length, 1);
      assert.equal(page.address, 'Cusco');
      await owner('/companies/' + company.id, request('DELETE', undefined, 409));
      await admin('/services/' + service.id, request('PUT', { state: 'HIDDEN' }, 200));
      assert.deepEqual((await visitor(companyQuery)).data, []);
      page = (await visitor('/microsites/' + company.slug)).data;
      assert.equal(page.services.length, 0);
      await owner('/services/' + service.id, request('PUT', { state: 'PUBLISHED' }, 403));
      await admin('/services/' + service.id, request('PUT', { state: 'PUBLISHED' }, 200));
      await admin('/companies/' + company.id, request('PUT', { state: 'SUSPENDED' }, 200));
      assert.deepEqual((await visitor(serviceQuery)).data, []);
      await visitor('/microsites/' + company.slug, { status: 404 });
      assert.equal((await visitor(list)).data.some((row) => row.origin === 'company'), false);
      await visitor(detailPath, { status: 404 });
      await owner('/services/' + service.id, request('PUT', { title: 'Edición suspendida' }, 403));
      await admin('/companies/' + company.id, request('PUT', { state: 'PUBLISHED' }, 200));
    });

    await t.test('persistencia tras reinicio, sesión revocable y suspensión', async () => {
      await stopApi(api);
      api = await startApi(port);
      assert.equal((await visitor('/microsites/' + company.slug)).data.services[0].id, service.id);
      assert.equal((await owner('/auth/me')).data.id, provider.id);
      assert.equal((await customer('/me/favorites')).data.some((item) => item.id === historicServiceId), true);
      assert.equal((await customer(detailPath)).data.saved, true);
      await admin('/admin/users/' + customerData.id, request('PATCH', { state: 'suspended' }, 200));
      assert.equal((await customer('/auth/me')).data, null);
      await customer('/auth/login', request('POST', { email: emailOf('customer'), password }, 401));
      await stranger('/services/' + service.id, request('DELETE', undefined, 403));
      await owner('/services/' + service.id, request('DELETE', undefined, 204));
      await owner('/companies/' + company.id, request('DELETE', undefined, 204));
      await visitor('/microsites/' + company.slug, { status: 404 });
      await discardImages([
        company.logo, company.cover,
        ...company.images.map(({ url }) => url), ...service.images.map(({ url }) => url),
      ]);
      await owner('/auth/logout', request('POST', undefined, 204));
      await owner('/me/service-favorites', { status: 401 });
      await admin('/auth/logout', request('POST', undefined, 204));
      assert.equal((await visitor('/auth/me', {
        headers: { Authorization: 'Bearer ' + administrator.token }, keepCookies: false,
      })).data, null);
    });
  });
} finally {
  await stopApi(api);
  const ids = [...fixtures];
  if (ids.length) {
    const publications = await prisma.publication.findMany({
      where: { user_id: { in: ids } }, include: { images: true },
    });
    const companies = await prisma.company.findMany({
      where: { owner_id: { in: ids } }, include: { images: true, services: { include: { images: true } } },
    });
    await prisma.$transaction([
      prisma.service.deleteMany({ where: { company: { owner_id: { in: ids } } } }),
      prisma.company.deleteMany({ where: { owner_id: { in: ids } } }),
      prisma.publication.deleteMany({ where: { user_id: { in: ids } } }),
      prisma.user.deleteMany({ where: { id: { in: ids } } }),
    ]);
    await discardImages([
      ...publications.flatMap((item) => [item.image, ...item.images.map(({ url }) => url)]),
      ...companies.flatMap((item) => [item.logo, item.cover, ...item.images.map(({ url }) => url),
        ...item.services.flatMap((service) => service.images.map(({ url }) => url))]),
    ]);
  }
  await prisma.$disconnect();
}
