import bcrypt from 'bcryptjs';
import { prisma, roleId } from '../src/core.js';

function promptPassword() {
  if (!process.stdin.isTTY) throw new Error('Usa una terminal interactiva o define ADMIN_PASSWORD.');
  return new Promise((resolve, reject) => {
    const input = process.stdin;
    let password = '';
    process.stdout.write('Contraseña del administrador (10 a 72 bytes, entrada oculta) ');
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.resume();
    function finish() {
      input.setRawMode(false);
      input.off('data', receive);
      input.pause();
      process.stdout.write('\n');
    }
    function receive(chunk) {
      for (const letter of chunk) {
        if (letter === '\u0003') {
          finish();
          reject(new Error('Operación cancelada.'));
          return;
        }
        if (letter === '\r' || letter === '\n') {
          finish();
          resolve(password);
          return;
        }
        if (letter === '\u007f' || letter === '\b') password = [...password].slice(0, -1).join('');
        else if (letter >= ' ') password += letter;
      }
    }
    input.on('data', receive);
  });
}

try {
  const [rawEmail = '', rawName = ''] = process.argv.slice(2);
  const email = rawEmail.trim().toLowerCase();
  const name = rawName.trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 190 || !name || name.length > 150) {
    throw new Error('Uso: npm.cmd run admin:create -- correo@dominio.pe "Nombre"');
  }
  const password = process.env.ADMIN_PASSWORD || await promptPassword();
  if (password.length < 10 || Buffer.byteLength(password) > 72) throw new Error('Contraseña fuera de rango.');
  await prisma.user.create({ data: { name, email, role_id: await roleId('ADMIN'), password_hash: await bcrypt.hash(password, 12) } });
  console.log('Cuenta administradora creada.');
} catch (error) {
  console.error(error.code === 'P2002' ? 'El correo ya pertenece a una cuenta.' : error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
