import { HttpError } from '../core.js';

export function text(value, label, max, { required = false, min = 1 } = {}) {
  if ((value === undefined || value === null || value === '') && !required) return null;
  if (typeof value !== 'string') throw new HttpError(422, label + ' debe contener texto.');
  const result = value.trim();
  if (!result && !required) return null;
  if (result.length < min || result.length > max) {
    throw new HttpError(422, label + ' debe tener entre ' + min + ' y ' + max + ' caracteres.');
  }
  return result;
}

export function option(value, options, label) {
  if (!options.includes(value)) throw new HttpError(422, label + ' no válido.');
  return value;
}

export function limaDate(value, label) {
  if (!value) return null;
  const input = value instanceof Date ? value.toISOString() : value;
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(input)) {
    throw new HttpError(422, label + ' no válida.');
  }
  const minutes = input.slice(0, 16);
  const civil = new Date(minutes + ':00Z');
  const instant = new Date(input + (/(Z|[+-]\d{2}:\d{2})$/.test(input) ? '' : '-05:00'));
  if (isNaN(instant.getTime()) || isNaN(civil.getTime()) || civil.toISOString().slice(0, 16) !== minutes) {
    throw new HttpError(422, label + ' no válida.');
  }
  return instant;
}

export function limaDay(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
