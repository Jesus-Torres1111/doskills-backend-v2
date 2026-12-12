const prisma = require("../utils/db");
const bcrypt = require("bcryptjs");
const { sendEmailManual } = require("../utils/mailer");

const ROLES_PLATAFORMA = ["SUPER_ADMIN", "SOPORTE"];

const esPlataforma = (rol) =>
  ROLES_PLATAFORMA.includes(String(rol || "").toUpperCase());

const esSuperAdmin = (rol) =>
  String(rol || "").toUpperCase() === "SUPER_ADMIN";

const obtenerNombreOperador = async (user) => {
  const idOperador = Number(user?.id_usuario || user?.id);
  if (idOperador) {
    const usr = await prisma.usuarios.findUnique({
      where: { id_usuario: idOperador },
      select: { nombre: true, apellidos: true, usuario: true },
    });
    if (usr) {
      return `${usr.nombre || ""} ${usr.apellidos || ""}`.trim() || usr.usuario;
    }
  }
  return user?.usuario || user?.email || "Soporte DoSkills";
};

const getResumenPlataforma = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Acceso restringido a SUPER_ADMIN o SOPORTE." });
    }

    const [
      empresas,
      totalUsuarios,
      totalTrabajadores,
      totalCapacitaciones,
      solicitudesPendientes,
      totalCiiu,
      totalUbigeos,
    ] = await Promise.all([
      prisma.empresa.findMany({
        orderBy: { fecha_registro: "desc" },
        include: {
          _count: {
            select: {
              sede: true,
              usuarios: true,
              trabajadores: true,
              capacitaciones: true,
            },
          },
          usuarios: {
            where: { rol: { in: ["ADMINISTRADOR", "Administrador"] } },
            take: 1,
            select: {
              id_usuario: true,
              nombre: true,
              apellidos: true,
              email: true,
              usuario: true,
              cargo: true,
            },
          },
        },
      }),
      prisma.usuarios.count({ where: { id_empresa: { not: null } } }),
      prisma.trabajadores.count(),
      prisma.capacitaciones.count(),
      prisma.solicitudes_contacto.count({ where: { estado: "Pendiente" } }),
      prisma.catalogo_ciiu.count({ where: { activo: true } }),
      prisma.catalogo_ubigeo.count({ where: { activo: true } }),
    ]);

    const empresasActivas = empresas.filter((e) => e.estado).length;
    const empresasSuspendidas = empresas.length - empresasActivas;

    return res.json({
      kpis: {
        totalEmpresas: empresas.length,
        empresasActivas,
        empresasSuspendidas,
        totalUsuarios,
        totalTrabajadores,
        totalCapacitaciones,
        solicitudesPendientes,
        totalCiiu,
        totalUbigeos,
      },
      empresas: empresas.map((emp) => ({
        ...emp,
        adminPrincipal: emp.usuarios[0] || null,
      })),
    });
  } catch (error) {
    console.error("Error en getResumenPlataforma:", error);
    return res
      .status(500)
      .json({ error: "Error al cargar el panel de plataforma." });
  }
};

const getDetalleEmpresa = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const id_empresa = Number(req.params.id);
    const empresa = await prisma.empresa.findUnique({
      where: { id_empresa },
      include: {
        sede: {
          orderBy: [{ es_principal: "desc" }, { id_sede: "asc" }],
          include: {
            alcance: {
              include: {
                alcance_periodo: { orderBy: { anio: "desc" } },
              },
            },
            _count: { select: { usuarios: true, maestro_trabajadores: true } },
          },
        },
        usuarios: {
          orderBy: { id_usuario: "asc" },
          select: {
            id_usuario: true,
            nombre: true,
            apellidos: true,
            cargo: true,
            area: true,
            usuario: true,
            email: true,
            rol: true,
            estado: true,
            fecha_creacion: true,
            sede: { select: { nombre: true } },
          },
        },
      },
    });

    if (!empresa) {
      return res.status(404).json({ error: "Empresa no encontrada." });
    }

    return res.json(empresa);
  } catch (error) {
    console.error("Error en getDetalleEmpresa:", error);
    return res
      .status(500)
      .json({ error: "No se pudo obtener el detalle de la empresa." });
  }
};

const actualizarEmpresaSaaS = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res.status(403).json({
        error:
          "Solo el rol SUPER_ADMIN puede suspender empresas o modificar licencias.",
      });
    }

    const id_empresa = Number(req.params.id);
    const {
      estado,
      numero_sedes,
      bot_activo,
      bot_interno_activo,
      codigo_formato,
      revision_actual,
    } = req.body;

    const data = {};
    if (typeof estado === "boolean") data.estado = estado;
    if (typeof numero_sedes === "string") data.numero_sedes = numero_sedes;
    if (typeof bot_activo === "boolean") data.bot_activo = bot_activo;
    if (typeof bot_interno_activo === "boolean")
      data.bot_interno_activo = bot_interno_activo;
    if (typeof codigo_formato === "string") data.codigo_formato = codigo_formato;
    if (typeof revision_actual === "string")
      data.revision_actual = revision_actual;

    const actualizada = await prisma.empresa.update({
      where: { id_empresa },
      data,
    });

    return res.json({
      message: "Configuración de empresa actualizada.",
      empresa: actualizada,
    });
  } catch (error) {
    console.error("Error en actualizarEmpresaSaaS:", error);
    return res.status(500).json({ error: "No se pudo actualizar la empresa." });
  }
};

const resetClaveUsuarioSoporte = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const id_usuario = Number(req.params.id);
    const usuarioObj = await prisma.usuarios.findUnique({
      where: { id_usuario },
    });

    if (!usuarioObj) {
      return res.status(404).json({ error: "Usuario no encontrado." });
    }

    if (esPlataforma(usuarioObj.rol) && !esSuperAdmin(req.user?.rol)) {
      return res.status(403).json({
        error:
          "Soporte no puede modificar credenciales de cuentas internas de plataforma.",
      });
    }

    const claveTemporal = `Ds${Math.floor(100000 + Math.random() * 900000)}!`;
    const hash = await bcrypt.hash(claveTemporal, 10);

    await prisma.usuarios.update({
      where: { id_usuario },
      data: {
        contrasena: hash,
        estado: true,
        solicita_reset: false,
      },
    });

    return res.json({
      message: "Contraseña temporal generada correctamente.",
      usuario: usuarioObj.usuario,
      email: usuarioObj.email,
      claveTemporal,
    });
  } catch (error) {
    console.error("Error en resetClaveUsuarioSoporte:", error);
    return res
      .status(500)
      .json({ error: "No se pudo restablecer la contraseña." });
  }
};

const getSolicitudesContacto = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const solicitudes = await prisma.solicitudes_contacto.findMany({
      orderBy: { fecha_envio: "desc" },
    });
    return res.json(solicitudes);
  } catch (error) {
    return res
      .status(500)
      .json({ error: "Error al listar solicitudes de contacto." });
  }
};

const actualizarEstadoSolicitud = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const id_solicitud = Number(req.params.id);
    const { estado } = req.body;
    const operador =
      estado === "Atendido" ? await obtenerNombreOperador(req.user) : null;

    const updated = await prisma.solicitudes_contacto.update({
      where: { id_solicitud },
      data: {
        estado,
        fecha_atencion: estado === "Atendido" ? new Date() : null,
        atendido_por: estado === "Atendido" ? operador : null,
      },
    });

    return res.json(updated);
  } catch (error) {
    console.error("Error en actualizarEstadoSolicitud:", error);
    return res
      .status(500)
      .json({ error: "No se pudo actualizar la solicitud." });
  }
};

const responderSolicitudCorreo = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }

    const id_solicitud = Number(req.params.id);
    const { asunto, mensaje, marcarAtendido = true } = req.body;

    if (!mensaje || !String(mensaje).trim()) {
      return res.status(400).json({ error: "El mensaje es obligatorio." });
    }

    const solicitud = await prisma.solicitudes_contacto.findUnique({
      where: { id_solicitud },
    });

    if (!solicitud) {
      return res.status(404).json({ error: "Solicitud no encontrada." });
    }

    const escapeHtml = (str) =>
      String(str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");

    const cuerpoHtml = escapeHtml(String(mensaje).trim()).replace(/\n/g, "<br/>");
    const subject =
      (asunto && String(asunto).trim()) || "Respuesta a tu consulta en DoSkills";

    const html = `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;">
        <div style="background: #2563eb; padding: 20px 24px; color: #ffffff;">
          <h2 style="margin: 0; font-size: 18px; font-weight: 700;">DoSkills · Soporte y Atención</h2>
        </div>
        <div style="padding: 24px; color: #1e293b; font-size: 14px; line-height: 1.65;">
          ${cuerpoHtml}
        </div>
        <div style="padding: 16px 24px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b;">
          Enviado por el equipo de <strong>DoSkills</strong>${solicitud.empresa ? ` · Atención a ${escapeHtml(solicitud.empresa)}` : ""}
        </div>
      </div>
    `;

    const enviado = await sendEmailManual(
      solicitud.email,
      subject,
      html,
      req.user?.email || process.env.SMTP_FROM
    );

    if (!enviado) {
      return res.status(502).json({
        error: "Brevo no pudo enviar el correo. Verifica tu API_BREVO o SMTP_FROM.",
      });
    }

    let actualizada = solicitud;
    if (marcarAtendido && solicitud.estado === "Pendiente") {
      const operador = await obtenerNombreOperador(req.user);
      actualizada = await prisma.solicitudes_contacto.update({
        where: { id_solicitud },
        data: {
          estado: "Atendido",
          fecha_atencion: new Date(),
          atendido_por: operador,
        },
      });
    }

    return res.json({
      message: "Correo enviado correctamente vía Brevo.",
      solicitud: actualizada,
    });
  } catch (error) {
    console.error("Error en responderSolicitudCorreo:", error);
    return res
      .status(500)
      .json({ error: "No se pudo enviar el correo de respuesta." });
  }
};

const buscarCatalogoCiiu = async (req, res) => {
  try {
    const q = String(req.query.q || "").trim();
    const items = await prisma.catalogo_ciiu.findMany({
      where: q
        ? {
            OR: [
              { codigo: { contains: q } },
              { nombre: { contains: q } },
              { seccion_codigo: { contains: q } },
              { seccion_nombre: { contains: q } },
            ],
          }
        : undefined,
      orderBy: { codigo: "asc" },
    });
    return res.json(items);
  } catch (error) {
    return res.status(500).json({ error: "Error al consultar catálogo CIIU." });
  }
};

const crearCatalogoCiiu = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede crear códigos CIIU." });
    }

    const codigo = String(req.body.codigo || "").trim().toUpperCase();
    const seccion_codigo = String(req.body.seccion_codigo || "").trim().toUpperCase();
    const seccion_nombre = String(req.body.seccion_nombre || "").trim();
    const nombre = String(req.body.nombre || "").trim();
    const activo = req.body.activo !== undefined ? Boolean(req.body.activo) : true;

    if (!codigo || !seccion_codigo || !seccion_nombre || !nombre) {
      return res.status(400).json({
        error: "Completa código, letra de sección, nombre de sección y actividad.",
      });
    }

    const existe = await prisma.catalogo_ciiu.findUnique({ where: { codigo } });
    if (existe) {
      return res
        .status(409)
        .json({ error: `El código CIIU ${codigo} ya existe en el catálogo.` });
    }

    const nuevo = await prisma.catalogo_ciiu.create({
      data: {
        codigo,
        seccion_codigo,
        seccion_nombre,
        nombre,
        activo,
      },
    });

    return res.status(201).json(nuevo);
  } catch (error) {
    console.error("Error en crearCatalogoCiiu:", error);
    return res
      .status(500)
      .json({ error: "No se pudo crear la actividad económica." });
  }
};

const actualizarCatalogoCiiu = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede editar códigos CIIU." });
    }

    const codigoActual = String(req.params.codigo || "").trim();
    const nuevoCodigo = String(req.body.codigo || codigoActual).trim().toUpperCase();
    const seccion_codigo = String(req.body.seccion_codigo || "").trim().toUpperCase();
    const seccion_nombre = String(req.body.seccion_nombre || "").trim();
    const nombre = String(req.body.nombre || "").trim();
    const activo = typeof req.body.activo === "boolean" ? req.body.activo : undefined;

    if (!nuevoCodigo || !seccion_codigo || !seccion_nombre || !nombre) {
      return res.status(400).json({
        error: "Completa código, sección y descripción de la actividad.",
      });
    }

    if (nuevoCodigo !== codigoActual) {
      const colision = await prisma.catalogo_ciiu.findUnique({
        where: { codigo: nuevoCodigo },
      });
      if (colision) {
        return res
          .status(409)
          .json({ error: `Ya existe otro registro con el código ${nuevoCodigo}.` });
      }
    }

    const actualizado = await prisma.catalogo_ciiu.update({
      where: { codigo: codigoActual },
      data: {
        codigo: nuevoCodigo,
        seccion_codigo,
        seccion_nombre,
        nombre,
        ...(activo !== undefined ? { activo } : {}),
      },
    });

    return res.json(actualizado);
  } catch (error) {
    console.error("Error en actualizarCatalogoCiiu:", error);
    if (error?.code === "P2003") {
      return res.status(409).json({
        error: "No puedes cambiar el código porque hay empresas vinculadas a él.",
      });
    }
    return res
      .status(500)
      .json({ error: "No se pudo actualizar el código CIIU." });
  }
};

const toggleEstadoCiiu = async (req, res) => {
  try {
    if (!esPlataforma(req.user?.rol)) {
      return res.status(403).json({ error: "Acceso denegado." });
    }
    const { codigo } = req.params;
    const { activo } = req.body;
    const item = await prisma.catalogo_ciiu.update({
      where: { codigo },
      data: { activo: Boolean(activo) },
    });
    return res.json(item);
  } catch (error) {
    return res
      .status(500)
      .json({ error: "No se pudo actualizar el código CIIU." });
  }
};

const eliminarCatalogoCiiu = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede eliminar códigos CIIU." });
    }

    const codigo = String(req.params.codigo || "").trim();
    await prisma.catalogo_ciiu.delete({
      where: { codigo },
    });

    return res.json({ ok: true, codigo });
  } catch (error) {
    console.error("Error en eliminarCatalogoCiiu:", error);
    if (error?.code === "P2003") {
      return res.status(409).json({
        error:
          "Este código CIIU ya está asignado a una o más empresas. Márcalo como Oculto en lugar de eliminarlo.",
      });
    }
    return res
      .status(500)
      .json({ error: "No se pudo eliminar el código CIIU." });
  }
};

const getEquipoPlataforma = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede ver el equipo interno." });
    }
    const staff = await prisma.usuarios.findMany({
      where: { rol: { in: ROLES_PLATAFORMA } },
      orderBy: { id_usuario: "asc" },
      select: {
        id_usuario: true,
        nombre: true,
        apellidos: true,
        usuario: true,
        email: true,
        rol: true,
        cargo: true,
        estado: true,
        fecha_creacion: true,
      },
    });
    return res.json(staff);
  } catch (error) {
    return res.status(500).json({ error: "Error al listar equipo interno." });
  }
};

const crearUsuarioPlataforma = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede crear cuentas internas." });
    }
    const { nombre, apellidos, usuario, email, contrasena, rol, cargo } =
      req.body;
    const rolValido = String(rol || "").toUpperCase();

    if (!ROLES_PLATAFORMA.includes(rolValido)) {
      return res
        .status(400)
        .json({ error: "El rol debe ser SUPER_ADMIN o SOPORTE." });
    }
    if (!nombre || !usuario || !email || !contrasena) {
      return res
        .status(400)
        .json({ error: "Completa nombre, usuario, correo y contraseña." });
    }

    const hash = await bcrypt.hash(contrasena, 10);
    const nuevo = await prisma.usuarios.create({
      data: {
        id_empresa: null,
        nombre: nombre.trim(),
        apellidos: (apellidos || "").trim(),
        usuario: usuario.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        contrasena: hash,
        rol: rolValido,
        cargo:
          cargo ||
          (rolValido === "SUPER_ADMIN"
            ? "Administrador SaaS"
            : "Soporte Técnico"),
        area: "Plataforma DoSkills",
        estado: true,
      },
    });

    return res.status(201).json({
      message: `Cuenta ${rolValido} creada con éxito.`,
      usuario: {
        id_usuario: nuevo.id_usuario,
        nombre: nuevo.nombre,
        apellidos: nuevo.apellidos,
        usuario: nuevo.usuario,
        email: nuevo.email,
        rol: nuevo.rol,
        cargo: nuevo.cargo,
        estado: nuevo.estado,
        fecha_creacion: nuevo.fecha_creacion,
      },
    });
  } catch (error) {
    console.error("Error en crearUsuarioPlataforma:", error);
    return res.status(500).json({ error: "Usuario o correo ya registrado." });
  }
};

const actualizarUsuarioPlataforma = async (req, res) => {
  try {
    if (!esSuperAdmin(req.user?.rol)) {
      return res
        .status(403)
        .json({ error: "Solo SUPER_ADMIN puede editar cuentas internas." });
    }

    const id_usuario = Number(req.params.id);
    const actual = await prisma.usuarios.findUnique({ where: { id_usuario } });

    if (!actual || !esPlataforma(actual.rol)) {
      return res.status(404).json({ error: "Operador no encontrado." });
    }

    const idSesion = Number(req.user?.id_usuario || req.user?.id);
    const { nombre, apellidos, email, cargo, rol, estado } = req.body;

    const nuevoRol = rol ? String(rol).toUpperCase() : actual.rol;
    if (!ROLES_PLATAFORMA.includes(nuevoRol)) {
      return res
        .status(400)
        .json({ error: "El rol debe ser SUPER_ADMIN o SOPORTE." });
    }

    const nuevoEstado = typeof estado === "boolean" ? estado : actual.estado;

    if (idSesion === id_usuario && (!nuevoEstado || nuevoRol !== "SUPER_ADMIN")) {
      return res.status(400).json({
        error: "No puedes suspender ni quitar el rol SUPER_ADMIN a tu propia sesión.",
      });
    }

    if (
      actual.rol === "SUPER_ADMIN" &&
      actual.estado &&
      (!nuevoEstado || nuevoRol !== "SUPER_ADMIN")
    ) {
      const otrosSuperAdmins = await prisma.usuarios.count({
        where: {
          rol: "SUPER_ADMIN",
          estado: true,
          id_usuario: { not: id_usuario },
        },
      });
      if (otrosSuperAdmins === 0) {
        return res.status(400).json({
          error: "Debe existir al menos un SUPER_ADMIN activo en la plataforma.",
        });
      }
    }

    const data = {};
    if (typeof nombre === "string" && nombre.trim()) data.nombre = nombre.trim();
    if (typeof apellidos === "string") data.apellidos = apellidos.trim();
    if (typeof email === "string" && email.trim())
      data.email = email.trim().toLowerCase();
    if (typeof cargo === "string" && cargo.trim()) data.cargo = cargo.trim();
    data.rol = nuevoRol;
    data.estado = nuevoEstado;

    const actualizado = await prisma.usuarios.update({
      where: { id_usuario },
      data,
      select: {
        id_usuario: true,
        nombre: true,
        apellidos: true,
        usuario: true,
        email: true,
        rol: true,
        cargo: true,
        estado: true,
        fecha_creacion: true,
      },
    });

    return res.json(actualizado);
  } catch (error) {
    console.error("Error en actualizarUsuarioPlataforma:", error);
    return res
      .status(500)
      .json({ error: "No se pudo actualizar el operador (correo duplicado o error interno)." });
  }
};

module.exports = {
  getResumenPlataforma,
  getDetalleEmpresa,
  actualizarEmpresaSaaS,
  resetClaveUsuarioSoporte,
  getSolicitudesContacto,
  actualizarEstadoSolicitud,
  responderSolicitudCorreo,
  buscarCatalogoCiiu,
  crearCatalogoCiiu,
  actualizarCatalogoCiiu,
  toggleEstadoCiiu,
  eliminarCatalogoCiiu,
  getEquipoPlataforma,
  crearUsuarioPlataforma,
  actualizarUsuarioPlataforma,
};