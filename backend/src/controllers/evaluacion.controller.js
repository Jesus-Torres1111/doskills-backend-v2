const prisma = require("../utils/db");
const { ROLES, normalizarRol } = require("../middlewares/auth.middleware");

const shuffleArray = (array) => {
  if (!array || !Array.isArray(array)) return [];
  const copia = [...array];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copia[i], copia[j]] = [copia[j], copia[i]];
  }
  return copia;
};

const esPlataforma = (rol) =>
  [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(normalizarRol(rol));

const validarAccesoCapacitacion = async (idCapacitacion, user) => {
  const cap = await prisma.capacitaciones.findUnique({
    where: { id_capacitacion: parseInt(idCapacitacion) },
    select: { id_capacitacion: true, id_empresa: true },
  });
  if (!cap) return { ok: false, status: 404, error: "Capacitación no encontrada" };
  if (!esPlataforma(user?.rol) && cap.id_empresa !== user?.id_empresa) {
    return { ok: false, status: 403, error: "No tienes acceso a esta capacitación" };
  }
  return { ok: true, cap };
};

const validarAccesoEvaluacion = async (idEvaluacion, user) => {
  const evaluacion = await prisma.evaluacion.findUnique({
    where: { id_evaluacion: parseInt(idEvaluacion) },
    include: {
      capacitacion: { select: { id_empresa: true } },
    },
  });
  if (!evaluacion) {
    return { ok: false, status: 404, error: "Evaluación no encontrada" };
  }
  if (
    !esPlataforma(user?.rol) &&
    evaluacion.capacitacion?.id_empresa !== user?.id_empresa
  ) {
    return { ok: false, status: 403, error: "No tienes acceso a esta evaluación" };
  }
  return { ok: true, evaluacion };
};

const crearEvaluacion = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({ error: "Los auditores no pueden crear evaluaciones" });
    }

    const { id_capacitacion, tipo, titulo, preguntas, minutos_duracion } = req.body;

    if (!id_capacitacion || !Array.isArray(preguntas) || preguntas.length === 0) {
      return res.status(400).json({ error: "Faltan datos obligatorios" });
    }

    const acceso = await validarAccesoCapacitacion(id_capacitacion, req.user);
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error });
    }

    let fechaCierre = null;
    if (minutos_duracion && parseInt(minutos_duracion) > 0) {
      fechaCierre = new Date();
      fechaCierre.setMinutes(fechaCierre.getMinutes() + parseInt(minutos_duracion));
    }

    const nuevaEvaluacion = await prisma.evaluacion.create({
      data: {
        id_capacitacion: parseInt(id_capacitacion),
        tipo,
        titulo,
        fecha_cierre: fechaCierre,
        preguntas: {
          create: preguntas.map((p) => ({
            enunciado: p.enunciado,
            puntos: parseInt(p.puntos) || 4,
            opciones: {
              create: p.opciones.map((o) => ({
                texto: o.texto,
                es_correcta: o.es_correcta === true || o.es_correcta === "true",
              })),
            },
          })),
        },
      },
      include: {
        preguntas: {
          include: { opciones: true },
        },
      },
    });

    return res
      .status(201)
      .json({ message: "Evaluación creada con éxito", data: nuevaEvaluacion });
  } catch (error) {
    console.error("Error en crearEvaluacion:", error);
    return res
      .status(500)
      .json({ error: "Error al crear evaluación en la base de datos." });
  }
};

const obtenerParaResolver = async (req, res) => {
  try {
    const { id } = req.params;

    const evaluacion = await prisma.evaluacion.findUnique({
      where: { id_evaluacion: parseInt(id) },
      include: {
        capacitacion: {
          select: {
            tema_principal: true,
            expositor_nombre: true,
            empresa: {
              select: {
                nombre: true,
                logo_url: true,
                color_principal: true,
              },
            },
          },
        },
        preguntas: {
          include: {
            opciones: {
              select: { id_opcion: true, texto: true },
            },
          },
        },
      },
    });

    if (!evaluacion) {
      return res.status(404).json({ error: "Evaluación no encontrada" });
    }

    if (!evaluacion.estado) {
      return res
        .status(400)
        .json({ error: "El examen ha sido cerrado por el instructor." });
    }

    if (evaluacion.fecha_cierre && new Date() > new Date(evaluacion.fecha_cierre)) {
      return res
        .status(400)
        .json({ error: "El tiempo para responder este examen ha terminado." });
    }

    const evaluacionRandom = {
      ...evaluacion,
      preguntas: shuffleArray(evaluacion.preguntas).map((p) => ({
        ...p,
        opciones: shuffleArray(p.opciones),
      })),
    };

    return res.json(evaluacionRandom);
  } catch (error) {
    console.error("Error en obtenerParaResolver:", error);
    return res.status(500).json({ error: "Error al cargar examen" });
  }
};

const registrarIntento = async (req, res) => {
  try {
    const { id_evaluacion, dni, nombre, respuestas } = req.body;
    const dniLimpio = String(dni || "").trim();
    const nombreLimpio = String(nombre || "").trim();

    if (!id_evaluacion || !dniLimpio || !nombreLimpio) {
      return res.status(400).json({ error: "DNI y nombre completo son obligatorios." });
    }

    const evaluacion = await prisma.evaluacion.findUnique({
      where: { id_evaluacion: parseInt(id_evaluacion) },
      include: { preguntas: { include: { opciones: true } } },
    });

    if (!evaluacion) {
      return res.status(404).json({ error: "Evaluación no encontrada." });
    }

    if (!evaluacion.estado) {
      return res.status(400).json({ error: "El examen ya se encuentra cerrado." });
    }

    if (evaluacion.fecha_cierre && new Date() > new Date(evaluacion.fecha_cierre)) {
      return res
        .status(400)
        .json({ error: "El tiempo límite para enviar este examen ha vencido." });
    }

    const intentoPrevio = await prisma.intentoEvaluacion.findFirst({
      where: {
        id_evaluacion: parseInt(id_evaluacion),
        dni_trabajador: dniLimpio,
      },
    });

    if (intentoPrevio) {
      return res
        .status(400)
        .json({ error: "Ya has respondido este examen anteriormente." });
    }

    let notaBruta = 0;
    let puntajeMaximoPosible = 0;
    const mapaRespuestas = respuestas || {};

    evaluacion.preguntas.forEach((pregunta) => {
      puntajeMaximoPosible += pregunta.puntos;
      const opcionElegidaId = mapaRespuestas[pregunta.id_pregunta];

      if (opcionElegidaId) {
        const opcionCorrecta = pregunta.opciones.find((o) => o.es_correcta);
        if (
          opcionCorrecta &&
          opcionCorrecta.id_opcion === parseInt(opcionElegidaId)
        ) {
          notaBruta += pregunta.puntos;
        }
      }
    });

    const notaEnBase20 =
      puntajeMaximoPosible > 0
        ? Math.round((notaBruta / puntajeMaximoPosible) * 20)
        : 0;

    const estaAprobado = notaEnBase20 >= 13;

    await prisma.intentoEvaluacion.create({
      data: {
        id_evaluacion: parseInt(id_evaluacion),
        dni_trabajador: dniLimpio,
        nombre_completo: nombreLimpio,
        nota: notaEnBase20,
        respuestas_json: JSON.stringify(mapaRespuestas),
      },
    });

    return res.json({
      message: "Examen enviado",
      nota: notaEnBase20,
      maximo: 20,
      aprobado: estaAprobado,
    });
  } catch (error) {
    console.error("Error en registrarIntento:", error);
    return res.status(500).json({ error: "Error al calificar el examen" });
  }
};

const obtenerResultados = async (req, res) => {
  try {
    const { id } = req.params;
    const acceso = await validarAccesoEvaluacion(id, req.user);
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error });
    }

    const intentos = await prisma.intentoEvaluacion.findMany({
      where: { id_evaluacion: parseInt(id) },
      orderBy: { nota: "desc" },
    });
    return res.json(intentos);
  } catch (error) {
    console.error("Error en obtenerResultados:", error);
    return res.status(500).json({ error: "Error cargando resultados" });
  }
};

const eliminarEvaluacion = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({ error: "Los auditores no pueden eliminar evaluaciones" });
    }

    const { id } = req.params;
    const acceso = await validarAccesoEvaluacion(id, req.user);
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error });
    }

    await prisma.evaluacion.delete({ where: { id_evaluacion: parseInt(id) } });
    return res.json({ message: "Evaluación eliminada" });
  } catch (error) {
    console.error("Error en eliminarEvaluacion:", error);
    return res.status(500).json({ error: "Error al eliminar" });
  }
};

const editarEvaluacion = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({ error: "Los auditores no pueden editar evaluaciones" });
    }

    const { id } = req.params;
    const acceso = await validarAccesoEvaluacion(id, req.user);
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error });
    }

    const { tipo, titulo, preguntas, minutos_duracion } = req.body;
    const datosActualizar = { tipo, titulo };

    if (minutos_duracion !== undefined && minutos_duracion !== "") {
      const min = parseInt(minutos_duracion);
      if (min > 0) {
        const nuevaFecha = new Date();
        nuevaFecha.setMinutes(nuevaFecha.getMinutes() + min);
        datosActualizar.fecha_cierre = nuevaFecha;
      } else if (min === 0) {
        datosActualizar.fecha_cierre = null;
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.evaluacion.update({
        where: { id_evaluacion: parseInt(id) },
        data: datosActualizar,
      });

      await tx.pregunta.deleteMany({ where: { id_evaluacion: parseInt(id) } });

      for (const p of preguntas) {
        await tx.pregunta.create({
          data: {
            id_evaluacion: parseInt(id),
            enunciado: p.enunciado,
            puntos: parseInt(p.puntos) || 4,
            opciones: {
              create: p.opciones.map((o) => ({
                texto: o.texto,
                es_correcta: o.es_correcta === true || o.es_correcta === "true",
              })),
            },
          },
        });
      }
    });

    return res.json({ message: "Evaluación actualizada correctamente" });
  } catch (error) {
    console.error("Error en editarEvaluacion:", error);
    return res.status(500).json({ error: "Error al editar la evaluación." });
  }
};

const eliminarIntento = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({ error: "Los auditores no pueden eliminar intentos" });
    }

    const { id } = req.params;
    const intento = await prisma.intentoEvaluacion.findUnique({
      where: { id_intento: parseInt(id) },
      include: {
        evaluacion: {
          include: {
            capacitacion: { select: { id_empresa: true } },
          },
        },
      },
    });

    if (!intento) {
      return res.status(404).json({ error: "Intento no encontrado" });
    }

    if (
      !esPlataforma(req.user?.rol) &&
      intento.evaluacion?.capacitacion?.id_empresa !== req.user?.id_empresa
    ) {
      return res.status(403).json({ error: "No tienes acceso a este registro" });
    }

    await prisma.intentoEvaluacion.delete({
      where: { id_intento: parseInt(id) },
    });
    return res.json({ message: "Intento eliminado" });
  } catch (error) {
    console.error("Error en eliminarIntento:", error);
    return res.status(500).json({ error: "Error al eliminar intento" });
  }
};

const toggleEstado = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({ error: "Los auditores no pueden cambiar el estado" });
    }

    const { id } = req.params;
    const acceso = await validarAccesoEvaluacion(id, req.user);
    if (!acceso.ok) {
      return res.status(acceso.status).json({ error: acceso.error });
    }

    const { estado } = req.body;
    await prisma.evaluacion.update({
      where: { id_evaluacion: parseInt(id) },
      data: { estado: Boolean(estado) },
    });
    return res.json({ message: `Examen ${estado ? "Abierto" : "Cerrado"}` });
  } catch (error) {
    console.error("Error en toggleEstado:", error);
    return res.status(500).json({ error: "Error al cambiar estado" });
  }
};

module.exports = {
  crearEvaluacion,
  obtenerParaResolver,
  registrarIntento,
  obtenerResultados,
  eliminarEvaluacion,
  editarEvaluacion,
  eliminarIntento,
  toggleEstado,
};