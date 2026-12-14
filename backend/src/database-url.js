export function validatedDatabaseUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'mysql:' || !/^\/ayni_cusco_v2(?:_[a-z0-9]+)*$/.test(url.pathname)) {
    throw new Error('DATABASE_URL debe usar mysql:// y una base independiente llamada ayni_cusco_v2 o ayni_cusco_v2_<entorno>.');
  }
  return url;
}
