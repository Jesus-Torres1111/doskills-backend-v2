// backend/prisma/seed-superadmin.js
require('dotenv').config();
const prisma = require('../src/utils/db');

let bcrypt;
try {
  bcrypt = require('bcryptjs');
} catch {
  bcrypt = require('bcrypt');
}

async function main() {
  const email = 'superadmin@doskills.com';
  const usuario = 'superadmin';
  const passwordPlana = 'SuperAdmin2026*'; // Cámbiala después de tu primer ingreso
  const hash = await bcrypt.hash(passwordPlana, 10);

  const existente = await prisma.usuarios.findFirst({
    where: { OR: [{ email }, { usuario }] },
  });

  if (existente) {
    await prisma.usuarios.update({
      where: { id_usuario: existente.id_usuario },
      data: {
        rol: 'SUPER_ADMIN',
        id_empresa: null,
        contrasena: hash,
        estado: true,
      },
    });
    console.log('✅ Usuario SUPER_ADMIN actualizado correctamente.');
  } else {
    await prisma.usuarios.create({
      data: {
        id_empresa: null, // Global: pertenece a la plataforma DoSkills
        nombre: 'Super',
        apellidos: 'Administrador DoSkills',
        cargo: 'Director de Plataforma',
        area: 'Plataforma SaaS',
        usuario,
        email,
        contrasena: hash,
        rol: 'SUPER_ADMIN',
        estado: true,
      },
    });
    console.log('✅ Usuario SUPER_ADMIN creado correctamente.');
  }

  console.log(`   Usuario: ${usuario} | Correo: ${email} | Clave: ${passwordPlana}`);
}

main()
  .catch((e) => {
    console.error('❌ Error creando SUPER_ADMIN:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });