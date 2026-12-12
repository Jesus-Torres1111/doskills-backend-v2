const prisma = require("../utils/db");
const bcrypt = require("bcryptjs");
const { uploadFromBuffer } = require("../utils/uploadToFirebase");
const { sendEmailManual } = require("../utils/mailer");
const { ROLES } = require("../middlewares/auth.middleware");

const ROLES_PLATAFORMA = ["SUPER_ADMIN", "SOPORTE"];
const esPlataforma = (rol) =>
  ROLES_PLATAFORMA.includes(String(rol || "").toUpperCase());

const normalizarRolUpper = (rol) =>
  String(rol || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "_");

const listarEmpresasSaaS = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const empresas = await prisma.empresa.findMany({
      orderBy: { id_empresa: "asc" },
      include: {
        usuarios: {
          select: {
            id_usuario: true,
            nombre: true,
            apellidos: true,
            email: true,
            cargo: true,
            area: true,
            rol: true,
          },
        },
        _count: {
          select: { capacitaciones: true, trabajadores: true },
        },
      },
    });

    const respuesta = empresas.map((emp) => {
      let admins = 0;
      let auditores = 0;
      let supervisores = 0;

      emp.usuarios.forEach((u) => {
        const r = normalizarRolUpper(u.rol);
        if (r === "ADMINISTRADOR" || r === "ADMIN") admins++;
        else if (r === "AUDITOR") auditores++;
        else if (r === "SUPERVISOR") supervisores++;
      });

      const adminPrincipal =
        emp.usuarios.find((u) =>
          ["ADMINISTRADOR", "ADMIN"].includes(normalizarRolUpper(u.rol)),
        ) ||
        emp.usuarios[0] ||
        null;

      return {
        id_empresa: emp.id_empresa,
        nombre: emp.nombre,
        ruc: emp.ruc,
        numero_sedes: emp.numero_sedes,
        ciiu_seccion: emp.ciiu_seccion,
        ciiu_division: emp.ciiu_division,
        ciiu_actividad: emp.ciiu_actividad,
        direccion_principal: emp.direccion_principal,
        actividad_economica: emp.actividad_economica,
        codigo_formato: emp.codigo_formato,
        revision_actual: emp.revision_actual,
        logo_url: emp.logo_url,
        color_principal: emp.color_principal,
        estado: emp.estado,
        fecha_registro: emp.fecha_registro,
        admin_principal: adminPrincipal,
        admins,
        auditores,
        supervisores,
        total_usuarios: emp.usuarios.length,
        total_capacitaciones: emp._count.capacitaciones,
        total_trabajadores: emp._count.trabajadores,
      };
    });

    return res.json(respuesta);
  } catch (error) {
    console.error("Error en listarEmpresasSaaS:", error);
    return res.status(500).json({ error: "Error al listar empresas" });
  }
};

const obtenerDetalleEmpresaSaaS = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const empresa = await prisma.empresa.findUnique({
      where: { id_empresa: Number(req.params.id) },
      include: {
        _count: {
          select: { capacitaciones: true, trabajadores: true, usuarios: true },
        },
      },
    });

    if (!empresa) {
      return res.status(404).json({ error: "Empresa no encontrada" });
    }

    return res.json(empresa);
  } catch (error) {
    console.error("Error en obtenerDetalleEmpresaSaaS:", error);
    return res
      .status(500)
      .json({ error: "Error al obtener detalle de empresa" });
  }
};

const listarUsuariosEmpresaSaaS = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const usuarios = await prisma.usuarios.findMany({
      where: { id_empresa: Number(req.params.id) },
      orderBy: { id_usuario: "asc" },
      select: {
        id_usuario: true,
        nombre: true,
        apellidos: true,
        usuario: true,
        email: true,
        rol: true,
        cargo: true,
        area: true,
        estado: true,
        id_empresa: true,
        id_sede: true,
      },
    });

    return res.json(usuarios);
  } catch (error) {
    console.error("Error en listarUsuariosEmpresaSaaS:", error);
    return res
      .status(500)
      .json({ error: "Error al listar usuarios de empresa" });
  }
};

const crearEmpresa = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({
        error:
          "Acceso denegado: Solo Super Admin o Soporte pueden crear empresas",
      });
    }

    const {
      nombre,
      ruc,
      numero_sedes,
      ciiu_seccion,
      ciiu_division,
      ciiu_actividad,
      direccion_principal,
      sedes_adicionales,
      actividad_economica,
      codigo_formato,
      revision_actual,
      color_principal,
      admin_nombre,
      admin_cargo,
      admin_area,
      admin_email,
      admin_password,
    } = req.body;

    if (!nombre || !ruc) {
      return res
        .status(400)
        .json({ error: "Razón social y RUC son obligatorios" });
    }

    const sedesLimpias = Array.isArray(sedes_adicionales)
      ? sedes_adicionales.map((s) => String(s).trim()).filter(Boolean)
      : [];

    const resultado = await prisma.$transaction(async (tx) => {
      const nuevaEmpresa = await tx.empresa.create({
        data: {
          nombre: String(nombre).trim(),
          ruc: String(ruc).trim(),
          numero_sedes: numero_sedes ? String(numero_sedes).trim() : null,
          ciiu_seccion: ciiu_seccion ? String(ciiu_seccion).trim() : null,
          ciiu_division: ciiu_division ? String(ciiu_division).trim() : null,
          ciiu_actividad: ciiu_actividad ? String(ciiu_actividad).trim() : null,
          direccion_principal: direccion_principal || "Sede Principal",
          sedes_adicionales: sedesLimpias,
          actividad_economica: actividad_economica || "General",
          codigo_formato: codigo_formato || "FOR-SST-01",
          revision_actual: revision_actual || "00",
          color_principal: color_principal || "#2563eb",
          estado: true,
        },
      });

      const sedePrincipal = await tx.sede.create({
        data: {
          id_empresa: nuevaEmpresa.id_empresa,
          nombre: `Sede Principal · ${String(nombre).trim().slice(0, 60)}`,
          departamento: "Por definir",
          provincia: "Por definir",
          distrito: "Por definir",
          direccion: direccion_principal || "Dirección principal",
          es_principal: true,
        },
      });

      if (admin_email && admin_password) {
        const emailLimpio = String(admin_email).trim().toLowerCase();
        const baseUsuario = emailLimpio
          .split("@")[0]
          .replace(/[^a-z0-9]/g, "")
          .slice(0, 35);
        const usuarioUnico = `${baseUsuario}_${Math.floor(100 + Math.random() * 900)}`;
        const salt = await bcrypt.genSalt(10);
        const hashContrasena = await bcrypt.hash(String(admin_password), salt);

        await tx.usuarios.create({
          data: {
            nombre: (admin_nombre || `Admin ${nombre}`).trim(),
            usuario: usuarioUnico,
            email: emailLimpio,
            contrasena: hashContrasena,
            rol: ROLES?.ADMINISTRADOR || "Administrador",
            cargo: admin_cargo ? String(admin_cargo).trim() : null,
            area: admin_area ? String(admin_area).trim() : null,
            estado: true,
            solicita_reset: true,
            id_empresa: nuevaEmpresa.id_empresa,
            id_sede: sedePrincipal.id_sede,
          },
        });
      }

      return nuevaEmpresa;
    });

    return res
      .status(201)
      .json({ mensaje: "Empresa creada exitosamente", data: resultado });
  } catch (error) {
    console.error("Error al crear empresa:", error);
    if (error.code === "P2002") {
      return res.status(400).json({
        error: "El RUC o el correo del administrador ya están registrados.",
      });
    }
    return res.status(500).json({ error: "Error al crear la empresa" });
  }
};

const obtenerConfiguracion = async (req, res) => {
  try {
    const id_empresa = req.user?.id_empresa || 1;

    let empresa = await prisma.empresa.findUnique({
      where: { id_empresa },
    });

    if (!empresa && id_empresa === 1) {
      empresa = await prisma.empresa.create({
        data: {
          nombre: "Mi Empresa SaaS",
          ruc: "00000000000",
          actividad_economica: "Sistemas",
          codigo_formato: "01",
          revision_actual: "00",
        },
      });
    }

    return res.json(empresa);
  } catch (error) {
    console.error("Error en obtenerConfiguracion:", error);
    return res.status(500).json({ error: "Error al obtener datos de empresa" });
  }
};

const actualizarConfiguracion = async (req, res) => {
  try {
    const { id_empresa, ...datos } = req.body;
    const targetId = esPlataforma(req.user?.rol)
      ? Number(id_empresa)
      : req.user?.id_empresa;

    const actualizada = await prisma.empresa.update({
      where: { id_empresa: targetId },
      data: datos,
    });
    return res.json({ mensaje: "Configuración actualizada", data: actualizada });
  } catch (error) {
    console.error("Error en actualizarConfiguracion:", error);
    return res.status(500).json({ error: "Error al actualizar" });
  }
};

const toggleBotGlobal = async (req, res) => {
  try {
    const { tipo, estado } = req.body;
    const id_empresa = req.user?.id_empresa || 1;

    const dataToUpdate = {};
    if (tipo === "publico") dataToUpdate.bot_activo = Boolean(estado);
    if (tipo === "interno") dataToUpdate.bot_interno_activo = Boolean(estado);

    const actualizada = await prisma.empresa.update({
      where: { id_empresa },
      data: dataToUpdate,
    });

    return res.json({
      mensaje: "Estado del bot actualizado",
      data: actualizada,
    });
  } catch (error) {
    console.error("Error en toggleBotGlobal:", error);
    return res.status(500).json({ error: "Error al actualizar el bot" });
  }
};

const actualizarEmpresa = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const idEmpresa = Number(req.params.id);
    const {
      nombre,
      ruc,
      direccion_principal,
      actividad_economica,
      codigo_formato,
      revision_actual,
      color_principal,
      sedes_adicionales,
    } = req.body;

    const updateData = {
      nombre,
      ruc,
      direccion_principal,
      actividad_economica,
      codigo_formato,
      revision_actual,
      color_principal,
    };

    let sedesLimpias = null;
    if (sedes_adicionales !== undefined) {
      const parsed =
        typeof sedes_adicionales === "string"
          ? JSON.parse(sedes_adicionales)
          : sedes_adicionales;
      sedesLimpias = Array.isArray(parsed)
        ? parsed.map((s) => String(s).trim()).filter(Boolean)
        : [];
      updateData.sedes_adicionales = sedesLimpias;
    }

    if (req.file) {
      const folderPath = `empresas/empresa_${idEmpresa}/logo`;
      const resultadoFirebase = await uploadFromBuffer(
        req.file.buffer,
        folderPath,
        req.file.originalname,
      );
      updateData.logo_url = resultadoFirebase.secure_url;
    }

    const empresaActualizada = await prisma.$transaction(async (tx) => {
      const emp = await tx.empresa.update({
        where: { id_empresa: idEmpresa },
        data: updateData,
      });

      if (sedesLimpias && sedesLimpias.length > 0) {
        const sedesExistentes = await tx.sede.findMany({
          where: { id_empresa: idEmpresa },
          select: { nombre: true },
        });
        const nombresNorm = new Set(
          sedesExistentes.map((s) => s.nombre.trim().toLowerCase()),
        );

        const nuevasSedes = sedesLimpias.filter(
          (s) => !nombresNorm.has(s.toLowerCase()),
        );

        if (nuevasSedes.length > 0) {
          await tx.sede.createMany({
            data: nuevasSedes.map((nombreSede) => ({
              id_empresa: idEmpresa,
              nombre: nombreSede,
              departamento: "Por definir",
              provincia: "Por definir",
              distrito: "Por definir",
              direccion: direccion_principal || "Por definir",
              es_principal: false,
            })),
          });
        }
      }

      return emp;
    });

    return res.json(empresaActualizada);
  } catch (error) {
    console.error("Error al actualizar empresa:", error);
    return res.status(500).json({ error: "Error al actualizar la empresa" });
  }
};

const toggleEstadoEmpresa = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const idEmpresa = Number(req.params.id);
    const nuevoEstado = Boolean(req.body.estado);

    const empresaPrevia = await prisma.empresa.findUnique({
      where: { id_empresa: idEmpresa },
      include: { usuarios: true },
    });

    if (!empresaPrevia) {
      return res.status(404).json({ error: "Empresa no encontrada" });
    }

    const empresaActualizada = await prisma.$transaction(async (tx) => {
      const emp = await tx.empresa.update({
        where: { id_empresa: idEmpresa },
        data: { estado: nuevoEstado },
      });

      if (nuevoEstado) {
        await tx.usuarios.updateMany({
          where: { id_empresa: idEmpresa },
          data: { estado: true },
        });
      }

      return emp;
    });

    if (
      !empresaPrevia.estado &&
      nuevoEstado &&
      empresaPrevia.usuarios.length > 0
    ) {
      const admin = empresaPrevia.usuarios[0];
      if (admin?.email) {
        const loginUrl = `${(
          process.env.FRONTEND_URL || "http://localhost:3000"
        ).replace(/\/$/, "")}/`;
        const htmlCorreo = `
          <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 16px; color: #0f172a;">
            <p style="font-size: 12px; font-weight: bold; letter-spacing: 0.15em; color: #16a34a; text-transform: uppercase; margin: 0 0 8px;">DOSKILLS · CUENTA APROBADA</p>
            <h2 style="margin: 0 0 12px; font-size: 22px;">¡Tu empresa ya está activa!</h2>
            <p style="font-size: 14px; color: #475569; line-height: 1.5;">
              Hola <strong>${admin.nombre}</strong>, nuestro equipo de soporte validó el registro de <strong>${empresaPrevia.nombre}</strong> (RUC ${empresaPrevia.ruc}) y habilitó tu entorno en DoSkills.
            </p>
            <p style="font-size: 13px; color: #475569; line-height: 1.5;">
              Ya puedes iniciar sesión con tu correo <strong>${admin.email}</strong> y la contraseña temporal generada en tu constancia de registro.
            </p>
            <div style="margin: 26px 0; text-align: center;">
              <a href="${loginUrl}" style="display: inline-block; background-color: #2563eb; color: #ffffff; font-size: 14px; font-weight: bold; text-decoration: none; padding: 14px 28px; border-radius: 12px;">
                Ingresar a DoSkills
              </a>
            </div>
          </div>
        `;
        await sendEmailManual(
          admin.email,
          `Tu cuenta de ${empresaPrevia.nombre} ha sido aprobada en DoSkills`,
          htmlCorreo,
        ).catch((err) =>
          console.error("Error enviando correo de aprobación:", err),
        );
      }
    }

    return res.json(empresaActualizada);
  } catch (error) {
    console.error("Error al cambiar estado de empresa:", error);
    return res.status(500).json({ error: "Error al actualizar el estado" });
  }
};

const eliminarEmpresaSaaS = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado" });
    }

    const idEmpresa = Number(req.params.id);
    if (idEmpresa === 1) {
      return res
        .status(400)
        .json({ error: "No se puede eliminar la empresa principal." });
    }

    await prisma.empresa.delete({
      where: { id_empresa: idEmpresa },
    });

    return res.json({ mensaje: "Empresa eliminada correctamente" });
  } catch (error) {
    console.error("Error al eliminar empresa:", error);
    return res.status(500).json({ error: "Error al eliminar la empresa" });
  }
};

const obtenerSedesEmpresa = async (req, res) => {
  try {
    const idEmpresa = req.user.id_empresa;

    const empresa = await prisma.empresa.findUnique({
      where: { id_empresa: idEmpresa },
      select: {
        nombre: true,
        direccion_principal: true,
        sedes_adicionales: true,
      },
    });

    if (!empresa) {
      return res.status(404).json({ error: "Empresa no encontrada" });
    }

    const sedesJson = empresa.sedes_adicionales
      ? typeof empresa.sedes_adicionales === "string"
        ? JSON.parse(empresa.sedes_adicionales)
        : empresa.sedes_adicionales
      : [];

    const todasLasSedes = [empresa.direccion_principal, ...sedesJson].filter(
      Boolean,
    );

    return res.json({
      nombreEmpresa: empresa.nombre,
      sedes: todasLasSedes,
    });
  } catch (error) {
    console.error("Error en obtenerSedesEmpresa:", error);
    return res.status(500).json({ error: "Error al obtener sedes" });
  }
};

module.exports = {
  listarEmpresasSaaS,
  obtenerDetalleEmpresaSaaS,
  listarUsuariosEmpresaSaaS,
  obtenerConfiguracion,
  actualizarConfiguracion,
  toggleBotGlobal,
  crearEmpresa,
  actualizarEmpresa,
  toggleEstadoEmpresa,
  eliminarEmpresaSaaS,
  obtenerSedesEmpresa,
};