// backend/src/controllers/capacitacion.controller.js
const prisma = require("../utils/db");
const CapacitacionService = require("../services/capacitacion.service");
const ExcelService = require("../services/excel.service");
const {
  subirArchivosCapacitacion,
} = require("../services/capacitacionMedia.service");
const { procesarHora, normalizar } = require("../utils/formatters");
const { ROLES, normalizarRol } = require("../middlewares/auth.middleware");

const esPlataforma = (user) =>
  [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(normalizarRol(user?.rol));

const crearCapacitacion = async (req, res) => {
  try {
    const { participantes, institucion_procedencia, ...resto } = req.body;
    const usuarioId = req.user?.id || req.user?.id_usuario;
    const idEmpresa = req.user?.id_empresa;

    if (!usuarioId) return res.status(401).json({ error: "No autenticado" });
    if (!idEmpresa) {
      return res.status(403).json({ error: "Sesión sin empresa asignada." });
    }

    const listaParticipantes =
      typeof participantes === "string"
        ? JSON.parse(participantes)
        : participantes || [];

    const payload = {
      ...resto,
      institucion_procedencia: institucion_procedencia || null,
      expositor_firma: resto.expositor_firma || "",
      fecha: resto.fecha ? new Date(resto.fecha) : undefined,
      hora_inicio: procesarHora(resto.hora_inicio),
      hora_termino: procesarHora(resto.hora_termino),
      total_hombres: Number(resto.total_hombres) || 0,
      total_mujeres: Number(resto.total_mujeres) || 0,
      total_trabajadores: Number(resto.total_trabajadores) || 0,
      documentos: [],
      participantes: listaParticipantes,
    };

    const nueva = await CapacitacionService.create(
      payload,
      usuarioId,
      idEmpresa
    );

    const { urlFirma, documentos } = await subirArchivosCapacitacion({
      idCapacitacion: nueva.id_capacitacion,
      idEmpresa,
      files: req.files,
      participantes: listaParticipantes,
    });

    if (urlFirma) nueva.expositor_firma = urlFirma;
    if (documentos.length > 0) nueva.documentos = documentos;

    try {
      await prisma.notificacion.create({
        data: {
          id_empresa: idEmpresa,
          mensaje: `Se ha registrado una nueva capacitación: "${
            nueva.tema_principal || "Tema no especificado"
          }"`,
          tipo: "CAPACITACION",
          url_destino: `/dashboard/capacitaciones/${nueva.id_capacitacion}`,
        },
      });
    } catch (errNotif) {
      console.error("Error generando notificación:", errNotif);
    }

    return res
      .status(201)
      .json({ mensaje: "Registrado con éxito", data: nueva });
  } catch (error) {
    console.error("Error en crearCapacitacion:", error);
    if (error.code === "P2002") {
      return res
        .status(400)
        .json({ error: "El código de acta ya está registrado" });
    }
    return res
      .status(500)
      .json({ error: "Error al guardar", detalle: error.message });
  }
};

const obtenerCapacitaciones = async (req, res) => {
  try {
    const id_auth = req.user?.id_usuario || req.user?.id || -1;
    const rol_auth = req.user?.rol;
    const id_empresa = req.user?.id_empresa;

    const data = await CapacitacionService.getAll(
      id_auth,
      rol_auth,
      id_empresa
    );
    return res.json(data);
  } catch {
    return res
      .status(500)
      .json({ error: "Error al listar las capacitaciones" });
  }
};

const obtenerCapacitacion = async (req, res) => {
  try {
    const { id } = req.params;
    if (!id || id === "undefined" || isNaN(Number(id))) {
      return res.status(400).json({ error: "ID de capacitación inválido" });
    }

    const data = await CapacitacionService.getById(id);
    if (!data) return res.status(404).json({ error: "No encontrado" });

    if (!esPlataforma(req.user) && data.id_empresa !== req.user?.id_empresa) {
      return res.status(403).json({
        error: "Acceso denegado: Esta capacitación pertenece a otra empresa",
      });
    }

    return res.json(data);
  } catch (error) {
    console.error("Error en obtenerCapacitacion:", error);
    return res
      .status(500)
      .json({ error: "Error al obtener el detalle de la capacitación" });
  }
};

const actualizarCapacitacion = async (req, res) => {
  const idNum = parseInt(req.params.id, 10);
  try {
    const existente = await prisma.capacitaciones.findUnique({
      where: { id_capacitacion: idNum },
      select: { id_empresa: true },
    });
    if (!existente) return res.status(404).json({ error: "No encontrado" });

    if (
      !esPlataforma(req.user) &&
      existente.id_empresa !== req.user?.id_empresa
    ) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const { participantes, institucion_procedencia, ...resto } = req.body;
    const listaParticipantes =
      typeof participantes === "string"
        ? JSON.parse(participantes)
        : participantes || [];

    const payload = {
      ...resto,
      institucion_procedencia: institucion_procedencia || null,
      fecha: resto.fecha ? new Date(resto.fecha) : undefined,
      hora_inicio: procesarHora(resto.hora_inicio),
      hora_termino: procesarHora(resto.hora_termino),
      total_hombres: Number(resto.total_hombres) || 0,
      total_mujeres: Number(resto.total_mujeres) || 0,
      total_trabajadores: Number(resto.total_trabajadores) || 0,
      nuevosDocumentos: [],
      participantes: listaParticipantes,
    };

    [
      "id_capacitacion",
      "creado_por",
      "fecha_registro",
      "documentos",
      "faltantes",
      "cobertura",
      "id_empresa",
      "idEmpresa",
    ].forEach((key) => delete payload[key]);

    const actualizada = await CapacitacionService.update(idNum, payload);

    await subirArchivosCapacitacion({
      idCapacitacion: idNum,
      idEmpresa: existente.id_empresa,
      files: req.files,
      participantes: listaParticipantes,
    });

    return res.json({
      mensaje: "Capacitación actualizada correctamente",
      data: actualizada,
    });
  } catch (error) {
    console.error("Error en actualizarCapacitacion:", error);
    return res.status(500).json({
      error: "Error interno al procesar la actualización",
      detalle: error.message,
    });
  }
};

const eliminarCapacitacion = async (req, res) => {
  try {
    const idNum = Number(req.params.id);
    const existente = await prisma.capacitaciones.findUnique({
      where: { id_capacitacion: idNum },
      select: { id_empresa: true },
    });
    if (!existente) return res.status(404).json({ error: "No encontrado" });

    if (
      !esPlataforma(req.user) &&
      existente.id_empresa !== req.user?.id_empresa
    ) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    await CapacitacionService.delete(idNum);
    return res.json({ mensaje: "Eliminado correctamente" });
  } catch {
    return res.status(500).json({ error: "Error al eliminar" });
  }
};

const exportarExcel = async (req, res) => {
  try {
    const id_empresa = req.user?.id_empresa || 1;
    const empresa = await prisma.empresa.findUnique({ where: { id_empresa } });
    const capacitaciones = await prisma.capacitaciones.findMany({
      where: esPlataforma(req.user) ? {} : { id_empresa },
      include: { participantes: true },
      orderBy: { fecha: "desc" },
    });

    if (capacitaciones.length === 0) {
      return res.status(404).json({ error: "No hay datos" });
    }

    const workbook = await ExcelService.generateTrainingReport(
      capacitaciones,
      empresa
    );

    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      "attachment; filename=Reporte_Actas.xlsx"
    );
    await workbook.xlsx.write(res);
    return res.end();
  } catch (error) {
    console.error("Error Excel:", error);
    return res.status(500).json({ error: "Error al generar Excel" });
  }
};

const eliminarDocumento = async (req, res) => {
  try {
    await CapacitacionService.deleteDocument(req.params.idDoc);
    return res.json({ mensaje: "Foto eliminada correctamente" });
  } catch {
    return res.status(500).json({ error: "No se pudo eliminar la foto" });
  }
};

const registrarAsistencia = async (req, res) => {
  try {
    const { trabajadorId, capacitacionId, firma } = req.body;
    const asistencia = await prisma.asistencia.create({
      data: { trabajadorId, capacitacionId, firma },
    });
    return res.json(asistencia);
  } catch {
    return res.status(500).json({ error: "Error registrando asistencia" });
  }
};

const obtenerDetalleCumplimiento = async (req, res) => {
  try {
    const capacitacion = await prisma.capacitaciones.findUnique({
      where: { id_capacitacion: parseInt(req.params.id, 10) },
      include: { participantes: true },
    });
    if (!capacitacion) return res.status(404).json({ error: "No encontrado" });

    const planes = await prisma.planAnual.findMany({
      where: { id_empresa: capacitacion.id_empresa },
    });
    const temaCap = normalizar(capacitacion.tema_principal);
    const coincidencias = planes.filter((p) =>
      normalizar(p.tema).includes(temaCap)
    );

    return res.json({
      capacitacion: {
        tema: capacitacion.tema_principal,
        fecha: capacitacion.fecha,
      },
      coincidencias_plan: coincidencias.length,
      asistentes: capacitacion.participantes.length,
    });
  } catch {
    return res.status(500).json({ error: "Error calculando cumplimiento" });
  }
};

module.exports = {
  crearCapacitacion,
  obtenerCapacitaciones,
  obtenerCapacitacion,
  actualizarCapacitacion,
  eliminarCapacitacion,
  exportarExcel,
  obtenerDetalleCumplimiento,
  eliminarDocumento,
  registrarAsistencia,
};