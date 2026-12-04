const prisma = require('../utils/db');

let ciiuCache = null;
let ubigeoCache = null;


const getCatalogoCiiu = async (req, res) => {
  try {
    if (!ciiuCache) {
      const rows = await prisma.$queryRaw`
        SELECT codigo, grupo, nombre, division_codigo, division_nombre, seccion_codigo, seccion_nombre
        FROM catalogo_ciiu
        WHERE activo = 1
        ORDER BY seccion_codigo ASC, division_codigo ASC, codigo ASC
      `;

      ciiuCache = rows.map((r) => ({
        codigo: r.codigo,
        grupo: r.grupo,
        nombre: r.nombre,
        divisionCodigo: r.division_codigo,
        divisionNombre: r.division_nombre,
        seccionCodigo: r.seccion_codigo,
        seccionNombre: r.seccion_nombre,
      }));
    }

    res.set('Cache-Control', 'public, max-age=86400');
    return res.json(ciiuCache);
  } catch (error) {
    console.error('Error al cargar catálogo CIIU:', error);
    return res.status(500).json({ error: 'No se pudo cargar el catálogo CIIU' });
  }
};

const getCatalogoCiiuAdmin = async (req, res) => {
  try {
    const rows = await prisma.$queryRaw`
      SELECT codigo, grupo, nombre, division_codigo, division_nombre, seccion_codigo, seccion_nombre, activo
      FROM catalogo_ciiu
      ORDER BY seccion_codigo ASC, division_codigo ASC, codigo ASC
    `;

    const data = rows.map((r) => ({
      codigo: r.codigo,
      grupo: r.grupo,
      nombre: r.nombre,
      divisionCodigo: r.division_codigo,
      divisionNombre: r.division_nombre,
      seccionCodigo: r.seccion_codigo,
      seccionNombre: r.seccion_nombre,
      activo: Boolean(r.activo),
    }));

    return res.json(data);
  } catch (error) {
    console.error('Error al listar catálogo CIIU admin:', error);
    return res.status(500).json({ error: 'Error al obtener el catálogo completo' });
  }
};

const createCatalogoCiiu = async (req, res) => {
  try {
    const {
      codigo,
      grupo,
      nombre,
      divisionCodigo,
      divisionNombre,
      seccionCodigo,
      seccionNombre,
    } = req.body;

    if (!codigo || !grupo || !nombre || !divisionCodigo || !divisionNombre || !seccionCodigo || !seccionNombre) {
      return res.status(400).json({ error: 'Todos los campos del catálogo CIIU son obligatorios' });
    }

    const cleanCodigo = String(codigo).trim().toUpperCase();
    const cleanSeccion = String(seccionCodigo).trim().toUpperCase();

    const existente = await prisma.$queryRaw`
      SELECT codigo FROM catalogo_ciiu WHERE codigo = ${cleanCodigo} LIMIT 1
    `;
    if (Array.isArray(existente) && existente.length > 0) {
      return res.status(409).json({ error: `El código CIIU ${cleanCodigo} ya existe` });
    }

    await prisma.$executeRaw`
      INSERT INTO catalogo_ciiu (codigo, grupo, nombre, division_codigo, division_nombre, seccion_codigo, seccion_nombre, activo)
      VALUES (${cleanCodigo}, ${String(grupo).trim()}, ${String(nombre).trim()}, ${String(divisionCodigo).trim()}, ${String(divisionNombre).trim()}, ${cleanSeccion}, ${String(seccionNombre).trim()}, 1)
    `;

    ciiuCache = null; 
    return res.status(201).json({ message: 'Actividad CIIU creada correctamente', codigo: cleanCodigo });
  } catch (error) {
    console.error('Error al crear actividad CIIU:', error);
    return res.status(500).json({ error: 'No se pudo registrar la actividad CIIU' });
  }
};

const updateCatalogoCiiu = async (req, res) => {
  try {
    const { codigo } = req.params;
    const {
      grupo,
      nombre,
      divisionCodigo,
      divisionNombre,
      seccionCodigo,
      seccionNombre,
    } = req.body;

    if (!grupo || !nombre || !divisionCodigo || !divisionNombre || !seccionCodigo || !seccionNombre) {
      return res.status(400).json({ error: 'Todos los campos son obligatorios para actualizar' });
    }

    const updated = await prisma.$executeRaw`
      UPDATE catalogo_ciiu
      SET grupo = ${String(grupo).trim()},
          nombre = ${String(nombre).trim()},
          division_codigo = ${String(divisionCodigo).trim()},
          division_nombre = ${String(divisionNombre).trim()},
          seccion_codigo = ${String(seccionCodigo).trim().toUpperCase()},
          seccion_nombre = ${String(seccionNombre).trim()}
      WHERE codigo = ${String(codigo).trim()}
    `;

    if (!updated) {
      return res.status(404).json({ error: 'Código CIIU no encontrado' });
    }

    ciiuCache = null;
    return res.json({ message: 'Actividad CIIU actualizada correctamente' });
  } catch (error) {
    console.error('Error al actualizar actividad CIIU:', error);
    return res.status(500).json({ error: 'No se pudo actualizar la actividad CIIU' });
  }
};

const toggleEstadoCatalogoCiiu = async (req, res) => {
  try {
    const { codigo } = req.params;
    const { activo } = req.body;
    const nuevoEstado = activo ? 1 : 0;

    const updated = await prisma.$executeRaw`
      UPDATE catalogo_ciiu
      SET activo = ${nuevoEstado}
      WHERE codigo = ${String(codigo).trim()}
    `;

    if (!updated) {
      return res.status(404).json({ error: 'Código CIIU no encontrado' });
    }

    ciiuCache = null;
    return res.json({
      message: nuevoEstado ? 'Actividad CIIU reactivada' : 'Actividad CIIU desactivada',
      activo: Boolean(nuevoEstado),
    });
  } catch (error) {
    console.error('Error al cambiar estado CIIU:', error);
    return res.status(500).json({ error: 'No se pudo cambiar el estado de la actividad CIIU' });
  }
};

const getCatalogoUbigeo = async (req, res) => {
  try {
    if (!ubigeoCache) {
      const rows = await prisma.$queryRaw`
        SELECT ubigeo, departamento, provincia, distrito
        FROM catalogo_ubigeo
        WHERE activo = 1
        ORDER BY departamento ASC, provincia ASC, distrito ASC
      `;

      ubigeoCache = rows.map((r) => ({
        ubigeo: r.ubigeo,
        departamento: r.departamento,
        provincia: r.provincia,
        distrito: r.distrito,
      }));
    }

    res.set('Cache-Control', 'public, max-age=86400');
    return res.json(ubigeoCache);
  } catch (error) {
    console.error('Error al cargar catálogo Ubigeo:', error);
    return res.status(500).json({ error: 'No se pudo cargar el catálogo de Ubigeo' });
  }
};

module.exports = {
  getCatalogoCiiu,
  getCatalogoCiiuAdmin,
  createCatalogoCiiu,
  updateCatalogoCiiu,
  toggleEstadoCatalogoCiiu,
  getCatalogoUbigeo,
};