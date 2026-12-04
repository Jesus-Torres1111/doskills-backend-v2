const prisma = require("../utils/db");
const bcrypt = require("bcryptjs");

const ROLES_PLATAFORMA = ["SUPER_ADMIN", "SOPORTE"];

const esPlataforma = (rol) =>
  ROLES_PLATAFORMA.includes(String(rol || "").toUpperCase());

const esSuperAdmin = (rol) =>
  String(rol || "").toUpperCase() === "SUPER_ADMIN";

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

    const updated = await prisma.solicitudes_contacto.update({
      where: { id_solicitud },
      data: { estado },
    });
    return res.json(updated);
  } catch (error) {
    return res
      .status(500)
      .json({ error: "No se pudo actualizar la solicitud." });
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
              { seccion_nombre: { contains: q } },
            ],
          }
        : undefined,
      take: 50,
      orderBy: { codigo: "asc" },
    });
    return res.json(items);
  } catch (error) {
    return res.status(500).json({ error: "Error al consultar catálogo CIIU." });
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
        estado: nuevo.estado,
      },
    });
  } catch (error) {
    console.error("Error en crearUsuarioPlataforma:", error);
    return res.status(500).json({ error: "Usuario o correo ya registrado." });
  }
};

module.exports = {
  getResumenPlataforma,
  getDetalleEmpresa,
  actualizarEmpresaSaaS,
  resetClaveUsuarioSoporte,
  getSolicitudesContacto,
  actualizarEstadoSolicitud,
  buscarCatalogoCiiu,
  toggleEstadoCiiu,
  getEquipoPlataforma,
  crearUsuarioPlataforma,
};