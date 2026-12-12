const prisma = require('../utils/db');
const { ROLES, ROLES_EMPRESA, normalizarRol } = require('../middlewares/auth.middleware');

const resolveEmpresaId = (req) => {
  const rolUsuario = normalizarRol(req.user?.rol);
  if ([ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rolUsuario)) {
    const target = req.query?.id_empresa || req.body?.id_empresa;
    return target ? Number(target) : null;
  }
  return req.user?.id_empresa ? Number(req.user.id_empresa) : null;
};

const getConfiguracionEmpresa = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    if (!id_empresa) {
      return res.status(400).json({ error: 'No se identificó una empresa asociada a tu sesión.' });
    }

    const [empresa, sedes, usuarios] = await Promise.all([
      prisma.empresa.findUnique({ where: { id_empresa } }),
      prisma.sede.findMany({
        where: { id_empresa },
        include: {
          alcance: {
            include: {
              alcance_periodo: { orderBy: { anio: 'desc' } },
            },
          },
        },
        orderBy: [{ es_principal: 'desc' }, { id_sede: 'asc' }],
      }),
      prisma.usuarios.findMany({
        where: { id_empresa },
        select: {
          id_usuario: true,
          id_empresa: true,
          nombre: true,
          apellidos: true,
          cargo: true,
          area: true,
          usuario: true,
          email: true,
          rol: true,
          id_sede: true,
          id_alcance: true,
          estado: true,
          fecha_creacion: true,
        },
        orderBy: { id_usuario: 'asc' },
      }),
    ]);

    if (!empresa) {
      return res.status(404).json({ error: 'Empresa no encontrada en la base de datos.' });
    }

    return res.json({ empresa, sedes, usuarios });
  } catch (error) {
    console.error('Error al cargar configuración de empresa:', error);
    return res.status(500).json({ error: 'No se pudo cargar la configuración de la empresa.' });
  }
};

const updateEmpresa = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    if (!id_empresa) {
      return res.status(403).json({ error: 'Sesión sin empresa asignada.' });
    }

    const {
      nombre,
      actividad_economica,
      logo_url,
      color_principal,
      codigo_formato,
      revision_actual,
    } = req.body;

    if (nombre !== undefined && !String(nombre).trim()) {
      return res.status(400).json({ error: 'La razón social no puede estar vacía.' });
    }

    const empresaActualizada = await prisma.empresa.update({
      where: { id_empresa },
      data: {
        ...(nombre !== undefined && { nombre: String(nombre).trim() }),
        ...(actividad_economica !== undefined && {
          actividad_economica: String(actividad_economica).trim(),
        }),
        ...(logo_url !== undefined && { logo_url: logo_url || null }),
        ...(color_principal !== undefined && {
          color_principal: String(color_principal).trim() || '#2563EB',
        }),
        ...(codigo_formato !== undefined && {
          codigo_formato: String(codigo_formato).trim() || 'FOR-SST-01',
        }),
        ...(revision_actual !== undefined && {
          revision_actual: String(revision_actual).trim() || '01',
        }),
      },
    });

    return res.json({
      mensaje: 'Identidad y parámetros de actas actualizados correctamente.',
      empresa: empresaActualizada,
    });
  } catch (error) {
    console.error('Error al actualizar empresa:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la configuración corporativa.' });
  }
};

const createSede = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    if (!id_empresa) {
      return res.status(403).json({ error: 'Sesión sin empresa asignada.' });
    }

    const { nombre, departamento, provincia, distrito, direccion, es_principal } = req.body;

    if (!nombre?.trim() || !departamento || !provincia || !distrito) {
      return res.status(400).json({ error: 'Nombre y ubicación completa son obligatorios.' });
    }

    if (es_principal) {
      await prisma.sede.updateMany({
        where: { id_empresa },
        data: { es_principal: false },
      });
    }

    const nuevaSede = await prisma.sede.create({
      data: {
        id_empresa,
        nombre: nombre.trim(),
        departamento,
        provincia,
        distrito,
        direccion: direccion?.trim() || '',
        es_principal: Boolean(es_principal),
      },
      include: {
        alcance: { include: { alcance_periodo: true } },
      },
    });

    return res.status(201).json(nuevaSede);
  } catch (error) {
    console.error('Error al crear sede:', error);
    return res.status(500).json({ error: 'No se pudo registrar la sede.' });
  }
};

const updateSede = async (req, res) => {
  try {
    const id_sede = Number(req.params.id);
    const id_empresa = resolveEmpresaId(req);
    if (!id_empresa) {
      return res.status(403).json({ error: 'Sesión sin empresa asignada.' });
    }

    const sedeExistente = await prisma.sede.findFirst({
      where: { id_sede, id_empresa },
    });
    if (!sedeExistente) {
      return res.status(404).json({ error: 'Sede no encontrada en tu empresa.' });
    }

    const { nombre, departamento, provincia, distrito, direccion, es_principal } = req.body;

    if (es_principal) {
      await prisma.sede.updateMany({
        where: { id_empresa },
        data: { es_principal: false },
      });
    }

    const sedeActualizada = await prisma.sede.update({
      where: { id_sede },
      data: {
        nombre: nombre.trim(),
        departamento,
        provincia,
        distrito,
        direccion: direccion?.trim() || '',
        es_principal: Boolean(es_principal),
      },
    });

    return res.json(sedeActualizada);
  } catch (error) {
    console.error('Error al actualizar sede:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la sede.' });
  }
};

const deleteSede = async (req, res) => {
  try {
    const id_sede = Number(req.params.id);
    const id_empresa = resolveEmpresaId(req);

    const sedeExistente = await prisma.sede.findFirst({
      where: { id_sede, id_empresa: id_empresa || undefined },
    });
    if (!sedeExistente) {
      return res.status(404).json({ error: 'Sede no encontrada.' });
    }

    await prisma.sede.delete({ where: { id_sede } });
    return res.json({ message: 'Sede eliminada correctamente.' });
  } catch (error) {
    console.error('Error al eliminar sede:', error);
    return res.status(500).json({ error: 'No se pudo eliminar la sede.' });
  }
};

const createAlcance = async (req, res) => {
  try {
    const id_sede = Number(req.params.idSede);
    const id_empresa = resolveEmpresaId(req);
    const { tipo, nombre, descripcion, activo } = req.body;

    if (!tipo || !nombre?.trim()) {
      return res.status(400).json({ error: 'Tipo y nombre del alcance son obligatorios.' });
    }

    const sede = await prisma.sede.findFirst({
      where: { id_sede, id_empresa: id_empresa || undefined },
    });
    if (!sede) {
      return res.status(404).json({ error: 'La sede indicada no pertenece a tu empresa.' });
    }

    const nuevoAlcance = await prisma.alcance.create({
      data: {
        id_sede,
        tipo,
        nombre: nombre.trim(),
        descripcion: descripcion?.trim() || '',
        activo: activo !== undefined ? Boolean(activo) : true,
      },
      include: { alcance_periodo: true },
    });

    return res.status(201).json(nuevoAlcance);
  } catch (error) {
    console.error('Error al crear alcance:', error);
    return res.status(500).json({ error: 'No se pudo crear el alcance.' });
  }
};

const updateAlcance = async (req, res) => {
  try {
    const id_alcance = Number(req.params.id);
    const { tipo, nombre, descripcion, activo } = req.body;

    const actualizado = await prisma.alcance.update({
      where: { id_alcance },
      data: {
        ...(tipo !== undefined && { tipo }),
        ...(nombre !== undefined && { nombre: nombre.trim() }),
        ...(descripcion !== undefined && { descripcion: descripcion.trim() }),
        ...(activo !== undefined && { activo: Boolean(activo) }),
      },
    });

    return res.json(actualizado);
  } catch (error) {
    console.error('Error al actualizar alcance:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el alcance.' });
  }
};

const deleteAlcance = async (req, res) => {
  try {
    const id_alcance = Number(req.params.id);
    await prisma.alcance.delete({ where: { id_alcance } });
    return res.json({ message: 'Alcance eliminado correctamente.' });
  } catch (error) {
    console.error('Error al eliminar alcance:', error);
    return res.status(500).json({ error: 'No se pudo eliminar el alcance.' });
  }
};

const createPeriodo = async (req, res) => {
  try {
    const id_alcance = Number(req.params.idAlcance);
    const { anio, fecha_inicio, fecha_fin, estado } = req.body;

    const nuevoPeriodo = await prisma.alcance_periodo.create({
      data: {
        id_alcance,
        anio: Number(anio),
        fecha_inicio: new Date(`${fecha_inicio}T00:00:00.000Z`),
        fecha_fin: new Date(`${fecha_fin}T00:00:00.000Z`),
        estado: estado || 'Activo',
      },
    });

    return res.status(201).json(nuevoPeriodo);
  } catch (error) {
    console.error('Error al crear periodo:', error);
    return res.status(500).json({ error: 'No se pudo crear el periodo.' });
  }
};

const updatePeriodo = async (req, res) => {
  try {
    const id_periodo = Number(req.params.id);
    const { anio, fecha_inicio, fecha_fin, estado } = req.body;

    const actualizado = await prisma.alcance_periodo.update({
      where: { id_periodo },
      data: {
        anio: Number(anio),
        fecha_inicio: new Date(`${fecha_inicio}T00:00:00.000Z`),
        fecha_fin: new Date(`${fecha_fin}T00:00:00.000Z`),
        estado: estado || 'Activo',
      },
    });

    return res.json(actualizado);
  } catch (error) {
    console.error('Error al actualizar periodo:', error);
    return res.status(500).json({ error: 'No se pudo actualizar el periodo.' });
  }
};

const deletePeriodo = async (req, res) => {
  try {
    const id_periodo = Number(req.params.id);
    await prisma.alcance_periodo.delete({ where: { id_periodo } });
    return res.json({ message: 'Periodo eliminado.' });
  } catch (error) {
    console.error('Error al eliminar periodo:', error);
    return res.status(500).json({ error: 'No se pudo eliminar el periodo.' });
  }
};

const saveUsuarioEmpresa = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    const id_usuario = req.params.id ? Number(req.params.id) : null;
    const { nombre, apellidos, email, cargo, area, rol, id_sede, id_alcance, estado } = req.body;

    if (!id_usuario && (!nombre?.trim() || !email?.includes('@'))) {
      return res.status(400).json({ error: 'Nombre y correo corporativo válido son obligatorios.' });
    }

    const rolSolicitado = normalizarRol(rol || ROLES.CAPACITADOR);
    const rolEjecutor = normalizarRol(req.user?.rol || '');

    const todosLosRoles = [ROLES.SUPER_ADMIN, ROLES.SOPORTE, ...ROLES_EMPRESA];
    if (!todosLosRoles.includes(rolSolicitado)) {
      return res.status(400).json({ error: `El rol "${rol}" no es válido.` });
    }

    if (
      [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rolSolicitado) &&
      rolEjecutor !== ROLES.SUPER_ADMIN
    ) {
      return res.status(403).json({
        error: 'Solo el Super Administrador puede asignar roles de plataforma.',
      });
    }

    if (![ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rolSolicitado) && !id_empresa) {
      return res.status(400).json({ error: 'No se determinó la empresa del usuario.' });
    }

    if (id_usuario) {
      const actualizado = await prisma.usuarios.update({
        where: { id_usuario },
        data: {
          ...(nombre !== undefined && { nombre: nombre.trim() }),
          ...(apellidos !== undefined && { apellidos: apellidos.trim() }),
          ...(email !== undefined && { email: email.trim().toLowerCase() }),
          ...(cargo !== undefined && { cargo }),
          ...(area !== undefined && { area }),
          ...(rol !== undefined && { rol: rolSolicitado }),
          ...(id_sede !== undefined && { id_sede: id_sede ? Number(id_sede) : null }),
          ...(id_alcance !== undefined && { id_alcance: id_alcance ? Number(id_alcance) : null }),
          ...(estado !== undefined && { estado: Boolean(estado) }),
        },
      });
      return res.json(actualizado);
    }

    const baseUser = email.split('@')[0].toLowerCase().replace(/[^a-z0-9]/g, '');
    const username = `${baseUser}_${Math.floor(100 + Math.random() * 900)}`;

    const creado = await prisma.usuarios.create({
      data: {
        id_empresa: [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rolSolicitado) ? null : id_empresa,
        nombre: nombre.trim(),
        apellidos: apellidos?.trim() || '',
        email: email.trim().toLowerCase(),
        usuario: username,
        cargo: cargo || '',
        area: area || '',
        rol: rolSolicitado,
        id_sede: id_sede ? Number(id_sede) : null,
        id_alcance: id_alcance ? Number(id_alcance) : null,
        estado: true,
      },
    });

    return res.status(201).json(creado);
  } catch (error) {
    console.error('Error al guardar usuario:', error);
    return res.status(500).json({ error: 'No se pudo guardar el usuario (verifica si el correo ya existe).' });
  }
};

module.exports = {
  getConfiguracionEmpresa,
  updateEmpresa,
  createSede,
  updateSede,
  deleteSede,
  createAlcance,
  updateAlcance,
  deleteAlcance,
  createPeriodo,
  updatePeriodo,
  deletePeriodo,
  saveUsuarioEmpresa,
};