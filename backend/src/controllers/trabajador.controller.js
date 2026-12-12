const prisma = require("../utils/db");
const path = require("path");
const {
  uploadFromBuffer,
  uploadFromBase64,
} = require("../utils/uploadToFirebase");
const {
  procesarExcelTrabajadores,
} = require("../services/trabajadorExcel.service");
const { ROLES, normalizarRol } = require("../middlewares/auth.middleware");

const resolveEmpresaId = (req) => {
  const rol = normalizarRol(req.user?.rol);
  if ([ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rol)) {
    const target = req.query?.id_empresa || req.body?.id_empresa;
    return target ? Number(target) : null;
  }
  return req.user?.id_empresa ? Number(req.user.id_empresa) : null;
};

const obtenerTrabajadores = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    const filtro = id_empresa ? { id_empresa } : {};

    const trabajadores = await prisma.trabajadores.findMany({
      where: filtro,
      orderBy: [{ apellidos: "asc" }, { nombres: "asc" }],
    });
    return res.json(trabajadores);
  } catch (error) {
    console.error("Error al listar trabajadores:", error);
    return res.status(500).json({ error: "Error al listar trabajadores" });
  }
};

const getTrabajadoresSelect = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    const filtro = id_empresa ? { estado: true, id_empresa } : { estado: true };

    const trabajadores = await prisma.trabajadores.findMany({
      where: filtro,
      select: {
        id_trabajador: true,
        dni: true,
        nombres: true,
        apellidos: true,
        area: true,
        cargo: true,
        genero: true,
        firma_url: true,
        categoria: true,
      },
      orderBy: { apellidos: "asc" },
    });
    return res.json(trabajadores);
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error al cargar trabajadores" });
  }
};

const buscarPorDNI = async (req, res) => {
  try {
    const { dni } = req.params;
    const id_empresa = resolveEmpresaId(req);
    const trabajador = await prisma.trabajadores.findFirst({
      where: { dni, ...(id_empresa && { id_empresa }) },
    });
    if (!trabajador) return res.status(404).json({ error: "No encontrado" });
    return res.json(trabajador);
  } catch {
    return res.status(500).json({ error: "Error al buscar trabajador" });
  }
};

const guardarTrabajador = async (req, res) => {
  try {
    const {
      dni,
      nombres,
      apellidos,
      area,
      cargo,
      genero,
      categoria,
      firma_url,
    } = req.body;

    if (!dni || !nombres || !apellidos) {
      return res.status(400).json({ error: "DNI, nombres y apellidos son obligatorios." });
    }

    const empresaDestino = resolveEmpresaId(req);
    if (!empresaDestino) {
      return res.status(403).json({ error: "Sesión sin empresa asignada." });
    }

    let urlFinal = firma_url || null;
    if (firma_url && firma_url.startsWith("data:image")) {
      const upload = await uploadFromBase64(firma_url, "firmas_trabajadores");
      urlFinal = upload.secure_url;
    } else if (req.file) {
      const upload = await uploadFromBuffer(req.file.buffer, "firmas_trabajadores");
      urlFinal = upload.secure_url;
    }

    const trabajador = await prisma.trabajadores.upsert({
      where: { dni: String(dni).trim() },
      update: {
        nombres: String(nombres).trim(),
        apellidos: String(apellidos).trim(),
        area: area ? String(area).trim() : "General",
        cargo: cargo ? String(cargo).trim() : "Trabajador",
        genero: genero || "M",
        categoria: categoria || null,
        ...(urlFinal && { firma_url: urlFinal }),
        estado: true,
      },
      create: {
        dni: String(dni).trim(),
        nombres: String(nombres).trim(),
        apellidos: String(apellidos).trim(),
        area: area ? String(area).trim() : "General",
        cargo: cargo ? String(cargo).trim() : "Trabajador",
        genero: genero || "M",
        categoria: categoria || null,
        firma_url: urlFinal,
        id_empresa: empresaDestino,
        estado: true,
      },
    });
    return res.json(trabajador);
  } catch (error) {
    console.error("Error al guardar trabajador:", error);
    return res.status(500).json({ error: "Error al guardar trabajador" });
  }
};

const actualizarTrabajador = async (req, res) => {
  try {
    const { id } = req.params;
    const { id_trabajador, id_empresa, ...datos } = req.body;

    if (req.file) {
      const result = await uploadFromBuffer(
        req.file.buffer,
        "firmas_trabajadores",
        req.file.originalname
      );
      datos.firma_url = result.secure_url;
    }

    if (datos.estado !== undefined) {
      datos.estado = Boolean(datos.estado);
    }

    const trabajadorActualizado = await prisma.trabajadores.update({
      where: { id_trabajador: Number(id) },
      data: datos,
    });

    return res.json(trabajadorActualizado);
  } catch (error) {
    console.error("Error actualizando trabajador:", error);
    return res.status(500).json({ error: "Error al actualizar trabajador" });
  }
};

const eliminarTrabajador = async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.trabajadores.update({
      where: { id_trabajador: Number(id) },
      data: { estado: false },
    });
    return res.json({ message: "Trabajador cesado/desactivado correctamente" });
  } catch {
    return res.status(500).json({ error: "Error al desactivar trabajador." });
  }
};

const vaciarTrabajadores = async (req, res) => {
  try {
    const id_empresa = resolveEmpresaId(req);
    const resultado = await prisma.trabajadores.updateMany({
      where: { id_empresa, estado: true },
      data: { estado: false },
    });
    return res.json({
      mensaje: "Todos los trabajadores han sido desactivados.",
      registrosEliminados: resultado.count,
    });
  } catch {
    return res.status(500).json({ error: "Error al vaciar trabajadores." });
  }
};

const eliminarVariosTrabajadores = async (req, res) => {
  try {
    const { ids } = req.body;
    const id_empresa = resolveEmpresaId(req);
    const resultado = await prisma.trabajadores.updateMany({
      where: { id_trabajador: { in: ids }, id_empresa },
      data: { estado: false },
    });
    return res.json({
      mensaje: `${resultado.count} desactivados correctamente.`,
      registrosEliminados: resultado.count,
    });
  } catch {
    return res.status(500).json({ error: "Error al desactivar seleccionados." });
  }
};

const importarExcelInteligente = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: "Sube un archivo Excel (.xlsx)" });
    }
    const empresaDestino = resolveEmpresaId(req);
    if (!empresaDestino) {
      return res.status(403).json({ error: "Sesión sin empresa asignada." });
    }

    const resumen = await procesarExcelTrabajadores(
      req.file.buffer,
      empresaDestino
    );
    return res.json(resumen);
  } catch (error) {
    console.error("Error en importación Excel:", error);
    return res
      .status(error.status || 500)
      .json({ error: error.message || "Error procesando Excel" });
  }
};

const cargaMasivaFirmas = async (req, res) => {
  try {
    const archivos = req.files;
    if (!archivos || archivos.length === 0) {
      return res.status(400).json({ error: "No se enviaron archivos." });
    }

    const empresaDestino = resolveEmpresaId(req);
    const folderPath = `empresas/empresa_${empresaDestino}/firmas_trabajadores`;
    let actualizados = 0;
    let errores = 0;

    for (const archivo of archivos) {
      try {
        const dniExtraido = path.parse(archivo.originalname).name;
        if (/^\d{8}$/.test(dniExtraido)) {
          const result = await uploadFromBuffer(
            archivo.buffer,
            folderPath,
            archivo.originalname
          );
          const updated = await prisma.trabajadores.updateMany({
            where: { dni: dniExtraido, id_empresa: empresaDestino },
            data: { firma_url: result.secure_url },
          });
          if (updated.count > 0) actualizados++;
          else errores++;
        } else {
          errores++;
        }
      } catch {
        errores++;
      }
    }

    return res.json({
      mensaje: "Proceso masivo finalizado",
      total_procesados: archivos.length,
      actualizados_correctamente: actualizados,
      no_encontrados_o_error: errores,
    });
  } catch (error) {
    console.error("Error masivo:", error);
    return res.status(500).json({ error: "Error en la carga masiva" });
  }
};

const eliminarFirma = async (req, res) => {
  try {
    const { id } = req.params;
    await prisma.trabajadores.update({
      where: { id_trabajador: Number(id) },
      data: { firma_url: null },
    });
    return res.json({ mensaje: "Firma eliminada correctamente" });
  } catch {
    return res.status(500).json({ error: "Error al eliminar firma" });
  }
};

module.exports = {
  obtenerTrabajadores,
  buscarPorDNI,
  guardarTrabajador,
  eliminarTrabajador,
  vaciarTrabajadores,
  eliminarVariosTrabajadores,
  cargaMasivaFirmas,
  getTrabajadoresSelect,
  importarExcelInteligente,
  eliminarFirma,
  actualizarTrabajador,
};