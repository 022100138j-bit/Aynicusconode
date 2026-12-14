import { ok } from '../core.js';
import { getWeather } from '../services/weather.js';

export async function weather(_req, res) {
  return ok(res, await getWeather());
}
