import { HttpError } from '../core.js';

const production = process.env.NODE_ENV === 'production';

export function errorMiddleware(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  if (error.name === 'ZodError') {
    const issue = error.issues[0];
    const custom = issue?.code === 'custom' || /^(La |Las |Introduce )/.test(issue?.message || '');
    return res.status(422).json({
      error: custom ? issue.message : (issue?.path?.length ? 'Revisa los datos del campo indicado.' : 'Revisa los datos enviados.'),
      ...(issue?.path?.length && { field: issue.path.join('.') }),
    });
  }
  const mapped = {
    P2002: [409, 'Ese valor ya está registrado.'],
    P2003: [409, 'El registro está en uso o falta un registro relacionado.'],
    P2025: [404, 'El registro no existe.'],
    P2034: [409, 'El registro cambió durante la operación. Vuelve a intentarlo.'],
    P1000: [503, 'Revisa las credenciales de la base de datos.'],
    P1001: [503, 'No se pudo conectar a la base de datos.'],
    LIMIT_FILE_SIZE: [413, 'Cada imagen admite hasta 5 MB.'],
    LIMIT_UNEXPECTED_FILE: [422, 'Hay una imagen inesperada o se superó el límite de imágenes.'],
  }[error.code];
  if (mapped) return res.status(mapped[0]).json({ error: mapped[1] });
  if (error.name === 'MulterError') return res.status(422).json({ error: 'El formulario supera el límite permitido.' });
  if (error.status === 404) return res.status(404).json({ error: 'Recurso no encontrado.' });
  if (error.status === 400 || error.status === 413) {
    return res.status(error.status).json({ error: 'El formato o el tamaño de la solicitud es inválido.' });
  }
  console.error(production ? error.name : error);
  return res.status(500).json({ error: 'No se pudo completar la solicitud.' });
}
