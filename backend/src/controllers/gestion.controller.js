const prisma = require("../utils/db");
const {
  parsearPlanAnualExcel,
  normalizar,
} = require("../services/planAnualExcel.service");
const { ROLES, normalizarRol } = require("../middlewares/auth.middleware");

const DICCIONARIO_AREAS = {
  rrhh: ["recursos humanos", "personal", "rrhh", "bienestar", "social"],
  sig: ["sig", "sistema de gestion", "integrado", "calidad", "sso"],
  logistica: ["logistica", "almacen", "compras", "adquisiciones", "suministros"],
  planificacion: ["planificacion", "planeamiento", "control", "proyectos"],
  cifhs: ["cifhs", "hostigamiento", "comite de intervencion", "genero", "violencia"],
  eds: ["eds", "desempeño social", "equipo de desempeño"],
  scsst: ["scsst", "comite de seguridad", "csst"],
  agricola: ["agricola", "campo", "cosecha", "cultivo", "fitosanidad"],
  sanidad: ["sanidad", "evaluadores", "plagas"],
  riego: ["riego"],
  operaciones: ["operaciones", "planta", "packing"],
  mantenimiento: ["mantenimiento", "taller", "mecanizacion", "maquinaria", "mecanico"],
  mecanizacion: ["mecanizacion", "taller", "mantenimiento", "maquinaria"],
};

const subirPlanAnual = async (req, res) => {
  try {
    const rol = normalizarRol(req.user?.rol);
    if (rol === ROLES.AUDITOR) {
      return res.status(403).json({
        error: "Acceso denegado: Los auditores no pueden importar el plan anual",
      });
    }

    if (!req.file) {
      return res.status(400).json({ error: "No se subió ningún archivo" });
    }

    const id_empresa = req.user?.id_empresa;
    if (!id_empresa) {
      return res.status(403).json({
        error: "Sesión sin empresa asignada para asociar el plan anual.",
      });
    }

    const { nuevosPlanes, stats } = await parsearPlanAnualExcel(
      req.file.buffer,
      id_empresa
    );

    await prisma.planAnual.deleteMany({ where: { id_empresa } });
    if (nuevosPlanes.length > 0) {
      await prisma.planAnual.createMany({ data: nuevosPlanes });
    }

    return res.json({
      mensaje: "Importación completada",
      stats,
      total: nuevosPlanes.length,
    });
  } catch (error) {
    console.error("Error en subirPlanAnual:", error);
    return res.status(500).json({ error: error.message });
  }
};

const obtenerAvance = async (req, res) => {
  try {
    const id_usuario = req.user?.id_usuario || req.user?.id || null;
    const rol = normalizarRol(req.user?.rol);
    const id_empresa = req.user?.id_empresa;
    const esPlataforma = [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rol);

    const filtroSaaS = esPlataforma ? {} : { id_empresa };
    const veTodaEmpresa = [
      ROLES.ADMIN,
      ROLES.AUDITOR,
      ROLES.SUPER_ADMIN,
      ROLES.SOPORTE,
    ].includes(rol);

    const filtroCapacitaciones = veTodaEmpresa
      ? filtroSaaS
      : { creado_por: id_usuario || -1, ...filtroSaaS };

    const [planes, trabajadores, capacitaciones] = await Promise.all([
      prisma.planAnual.findMany({ where: filtroSaaS }),
      prisma.trabajadores.findMany({ where: { estado: true, ...filtroSaaS } }),
      prisma.capacitaciones.findMany({
        where: filtroCapacitaciones,
        include: { participantes: { select: { dni: true } } },
      }),
    ]);

    const trabajadoresNorm = trabajadores.map((t) => ({
      ...t,
      areaN: normalizar(t.area),
      catN: normalizar(t.categoria),
      cargoN: normalizar(t.cargo),
      palabrasOperaciones: ["operaciones", "planta", "packing"].some((op) =>
        normalizar(t.area).includes(op)
      ),
    }));

    const temasUnificados = {};
    planes.forEach((plan) => {
      const temaNorm = normalizar(plan.tema);
      if (!temasUnificados[temaNorm]) {
        temasUnificados[temaNorm] = {
          id_referencia: plan.id_plan,
          tema: plan.tema,
          mesesSet: new Set(),
          objetivosSet: new Set(),
          areasSet: new Set(),
          areasNorm: [],
        };
      }
      const entry = temasUnificados[temaNorm];
      if (plan.mes_programado) entry.mesesSet.add(plan.mes_programado);
      const objLimpio = plan.objetivo
        ? plan.objetivo.replace("Original: ", "")
        : "";
      if (objLimpio) entry.objetivosSet.add(objLimpio);

      if (plan.areas_objetivo) {
        plan.areas_objetivo.split(",").forEach((a) => {
          const areaTrim = a.trim();
          if (areaTrim) entry.areasSet.add(areaTrim);
        });
      }
    });

    Object.values(temasUnificados).forEach((entry) => {
      entry.areasNorm = Array.from(entry.areasSet).map((a) => normalizar(a));
    });

    const reporte = Object.values(temasUnificados).map((datosTema) => {
      const temaNorm = normalizar(datosTema.tema);
      const dnisAsistentes = new Set();

      capacitaciones.forEach((cap) => {
        const temaCap = normalizar(cap.tema_principal);
        if (temaCap.includes(temaNorm) || temaNorm.includes(temaCap)) {
          cap.participantes.forEach((p) => {
            if (p.dni) dnisAsistentes.add(p.dni);
          });
        }
      });

      const palabrasOperaciones = ["operaciones", "planta", "packing"];
      const trabajadoresObjetivo = trabajadoresNorm.filter((t) =>
        datosTema.areasNorm.some((areaPlan) => {
          if (t.palabrasOperaciones) {
            if (!palabrasOperaciones.some((op) => areaPlan.includes(op)))
              return false;
          }
          if (areaPlan.includes("agricola")) {
            const prohibidos = [
              "riego",
              "taller",
              "mecanico",
              "mecanizacion",
              "mantenimiento",
              "rrhh",
              "recursos humanos",
              "operaciones",
            ];
            if (prohibidos.some((p) => t.areaN.includes(p))) return false;
          }
          if (areaPlan.includes("riego")) {
            const prohibidos = ["operaciones", "agricola", "campo", "taller"];
            if (prohibidos.some((p) => t.areaN.includes(p))) return false;
          }

          if (DICCIONARIO_AREAS[areaPlan]) {
            return DICCIONARIO_AREAS[areaPlan].some(
              (sinonimo) =>
                t.areaN.includes(sinonimo) ||
                t.catN.includes(sinonimo) ||
                t.cargoN.includes(sinonimo)
            );
          }

          if (areaPlan.length > 3) {
            const prohibidasGen = [
              "area",
              "areas",
              "departamento",
              "gerencia",
              "jefatura",
              "procesos",
              "tema",
            ];
            if (prohibidasGen.includes(areaPlan)) return false;
            return (
              t.areaN.includes(areaPlan) ||
              t.catN.includes(areaPlan) ||
              t.cargoN.includes(areaPlan)
            );
          }
          return false;
        })
      );

      const metaTotal = trabajadoresObjetivo.length;
      const asistentesValidos = trabajadoresObjetivo.filter((t) =>
        dnisAsistentes.has(t.dni)
      );
      const faltantes = trabajadoresObjetivo.filter(
        (t) => !dnisAsistentes.has(t.dni)
      );

      let avanceReal = asistentesValidos.length;
      if (metaTotal === 0 && dnisAsistentes.size > 0)
        avanceReal = dnisAsistentes.size;

      const porcentaje =
        metaTotal > 0
          ? (avanceReal / metaTotal) * 100
          : avanceReal > 0
          ? 100
          : 0;

      return {
        id_plan: datosTema.id_referencia,
        tema: datosTema.tema,
        objetivo: Array.from(datosTema.objetivosSet).join(" + "),
        area: Array.from(datosTema.areasSet).join(", "),
        mes: Array.from(datosTema.mesesSet).join(" / "),
        meta_total: metaTotal,
        avance_real: avanceReal,
        porcentaje: Number(porcentaje.toFixed(1)),
        faltantes: faltantes.map((f) => ({
          dni: f.dni,
          apellidos: f.apellidos,
          nombres: f.nombres,
          cargo: f.cargo,
          categoria: f.categoria,
        })),
      };
    });

    reporte.sort((a, b) => a.porcentaje - b.porcentaje);
    return res.json(reporte);
  } catch (error) {
    console.error("Error en obtenerAvance:", error);
    return res.status(500).json({ error: "Error calculando avance" });
  }
};

const obtenerListaTemas = async (req, res) => {
  try {
    const rol = normalizarRol(req.user?.rol);
    const id_empresa = req.user?.id_empresa;
    const esPlataforma = [ROLES.SUPER_ADMIN, ROLES.SOPORTE].includes(rol);

    const planes = await prisma.planAnual.findMany({
      where: esPlataforma ? {} : { id_empresa },
      select: {
        tema: true,
        clasificacion: true,
        areas_objetivo: true,
        objetivo: true,
        categoria: true,
      },
      distinct: ["tema"],
    });
    return res.json(planes);
  } catch (error) {
    console.error("Error en obtenerListaTemas:", error);
    return res.status(500).json({ error: "Error cargando temas" });
  }
};

const vaciarPlanAnual = async (req, res) => {
  try {
    if (normalizarRol(req.user?.rol) === ROLES.AUDITOR) {
      return res.status(403).json({
        error: "Acceso denegado: Los auditores no pueden eliminar el plan anual",
      });
    }

    const id_empresa = req.user?.id_empresa;
    if (!id_empresa) {
      return res
        .status(400)
        .json({ error: "No se identificó la empresa del usuario." });
    }

    const resultado = await prisma.planAnual.deleteMany({
      where: { id_empresa },
    });

    return res.json({
      mensaje: "Plan anual eliminado correctamente.",
      registrosEliminados: resultado.count,
    });
  } catch (error) {
    console.error("Error vaciando plan anual:", error);
    return res
      .status(500)
      .json({ error: "Error al intentar vaciar el plan anual." });
  }
};

module.exports = {
  subirPlanAnual,
  obtenerAvance,
  obtenerListaTemas,
  vaciarPlanAnual,
};