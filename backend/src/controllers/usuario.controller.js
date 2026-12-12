const prisma = require("../utils/db");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const logger = require("../utils/logger");
const { sendEmailManual } = require("../utils/mailer");

const ROLES_PLATAFORMA = ["SUPER_ADMIN", "SOPORTE"];
const esPlataforma = (rol) =>
  ROLES_PLATAFORMA.includes(String(rol || "").toUpperCase());

const login = async (req, res) => {
  const identificador = String(req.body.usuario || "").trim();
  const { contrasena } = req.body;
  logger.info(`Intento de login para: ${identificador}`);

  try {
    if (!identificador || !contrasena) {
      return res
        .status(400)
        .json({ error: "Ingresa tu usuario/correo y contraseña" });
    }

    const esCorreo = identificador.includes("@");
    const userEncontrado = await prisma.usuarios.findUnique({
      where: esCorreo
        ? { email: identificador.toLowerCase() }
        : { usuario: identificador },
    });

    if (
      !userEncontrado ||
      !userEncontrado.contrasena ||
      !(await bcrypt.compare(contrasena, userEncontrado.contrasena))
    ) {
      logger.warn(`Credenciales inválidas para: ${identificador}`);
      return res.status(401).json({ error: "Credenciales inválidas" });
    }

    if (userEncontrado.id_empresa) {
      const empresa = await prisma.empresa.findUnique({
        where: { id_empresa: userEncontrado.id_empresa },
      });

      if (empresa && !empresa.estado) {
        logger.warn(
          `Intento de acceso bloqueado: Empresa inactiva o pendiente para ${identificador}`,
        );
        return res.status(403).json({
          error:
            "Tu empresa está pendiente de aprobación por soporte o se encuentra suspendida.",
        });
      }
    }

    if (!userEncontrado.estado) {
      logger.warn(`Cuenta desactivada: ${identificador}`);
      return res.status(403).json({
        error: "Tu cuenta se encuentra desactivada. Contacta al administrador.",
      });
    }

    const token = jwt.sign(
      {
        id: userEncontrado.id_usuario,
        rol: userEncontrado.rol,
        id_empresa: userEncontrado.id_empresa,
      },
      process.env.JWT_SECRET,
      { expiresIn: "8h" },
    );

    res.cookie("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "Lax",
      maxAge: 8 * 60 * 60 * 1000,
    });

    const { contrasena: _, ...datosUsuario } = userEncontrado;

    logger.info(`Login exitoso: ${identificador} (${userEncontrado.rol})`);

    return res.json({
      mensaje: "Bienvenido al Sistema 👋",
      token,
      usuario: {
        ...datosUsuario,
        solicita_reset: userEncontrado.solicita_reset,
      },
    });
  } catch (error) {
    logger.error(`Error en login para ${identificador}: ${error.message}`);
    return res.status(500).json({ error: "Error al iniciar sesión" });
  }
};

const obtenerUsuarios = async (req, res) => {
  try {
    let whereClause = {};

    if (!esPlataforma(req.user?.rol)) {
      whereClause = {
        id_empresa: req.user?.id_empresa,
        rol: { notIn: ["Soporte", "SOPORTE", "SUPER_ADMIN"] },
      };
    }

    const usuarios = await prisma.usuarios.findMany({
      where: whereClause,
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
    console.error(error);
    return res.status(500).json({ error: "Error al obtener usuarios" });
  }
};

const registrarUsuario = async (req, res) => {
  try {
    const {
      nombre_completo,
      nombre,
      apellidos,
      cargo,
      area,
      usuario,
      password,
      contrasena,
      rol,
      email,
      id_empresa,
      id_sede,
    } = req.body;

    const nombreFinal = nombre_completo || nombre;
    let passOriginal = password || contrasena;

    const esTemporal = !passOriginal;
    if (esTemporal) {
      passOriginal = crypto.randomBytes(4).toString("hex");
    }

    if (!nombreFinal || !usuario || !rol || !email) {
      return res.status(400).json({
        error: "Faltan campos obligatorios (nombre, usuario, rol, email)",
      });
    }

    const usuarioNormalizado = String(usuario).trim();
    const emailNormalizado = String(email).trim().toLowerCase();

    const existe = await prisma.usuarios.findUnique({
      where: { usuario: usuarioNormalizado },
    });
    if (existe) {
      return res
        .status(400)
        .json({ error: "El nombre de usuario ya está en uso" });
    }

    const existeEmail = await prisma.usuarios.findUnique({
      where: { email: emailNormalizado },
    });
    if (existeEmail) {
      return res.status(400).json({ error: "El correo ya está registrado" });
    }

    const salt = await bcrypt.genSalt(10);
    const hashContrasena = await bcrypt.hash(passOriginal, salt);

    const usuarioActual = req.user || {};
    const empresaDestino = esPlataforma(usuarioActual.rol)
      ? id_empresa || null
      : usuarioActual.id_empresa;

    const nuevoUsuario = await prisma.usuarios.create({
      data: {
        nombre: String(nombreFinal).trim(),
        apellidos: apellidos ? String(apellidos).trim() : null,
        cargo: cargo ? String(cargo).trim() : null,
        area: area ? String(area).trim() : null,
        usuario: usuarioNormalizado,
        email: emailNormalizado,
        contrasena: hashContrasena,
        rol,
        estado: true,
        solicita_reset: true,
        id_empresa: empresaDestino,
        id_sede: id_sede ? Number(id_sede) : null,
      },
    });

    const loginUrl = `${process.env.FRONTEND_URL || "http://localhost:3000"}/`;
    const html = `
      <h1>Bienvenido a DoSkills, ${nombreFinal}</h1>
      <p>Se ha creado una cuenta para ti en el sistema de gestión SST.</p>
      <p><strong>Usuario o correo:</strong> ${usuarioNormalizado} / ${emailNormalizado}</p>
      <p><strong>Contraseña Temporal:</strong> ${passOriginal}</p>
      <p>Por seguridad, te recomendamos cambiar tu contraseña al iniciar sesión.</p>
      <a href="${loginUrl}" style="background-color: #2563eb; color: white; padding: 10px 20px; text-decoration: none; border-radius: 6px; display: inline-block;">Iniciar Sesión</a>
    `;

    await sendEmailManual(
      emailNormalizado,
      "Bienvenido a DoSkills - Tus credenciales de acceso",
      html,
    );

    const { contrasena: _, ...usuarioSinPass } = nuevoUsuario;

    return res.status(201).json({
      mensaje: "Usuario creado con éxito y correo enviado",
      usuario: usuarioSinPass,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error al registrar usuario" });
  }
};

const actualizarUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const {
      nombre_completo,
      nombre,
      apellidos,
      cargo,
      area,
      usuario,
      password,
      contrasena,
      rol,
      estado,
      email,
      id_sede,
    } = req.body;

    const nombreFinal = nombre_completo || nombre;
    const passFinal = password || contrasena;

    if (!nombreFinal || !usuario || !rol || estado === undefined) {
      return res.status(400).json({
        error: "Faltan campos obligatorios (nombre, usuario, rol, estado)",
      });
    }

    const idUsuario = parseInt(id, 10);

    const existe = await prisma.usuarios.findUnique({
      where: { usuario: String(usuario).trim() },
    });

    if (existe && existe.id_usuario !== idUsuario) {
      return res.status(400).json({
        error: "El nombre de usuario ya está en uso por otra persona",
      });
    }

    const datosActualizar = {
      nombre: String(nombreFinal).trim(),
      usuario: String(usuario).trim(),
      email: email ? String(email).trim().toLowerCase() : undefined,
      rol,
      estado: Boolean(estado),
    };

    if (apellidos !== undefined) {
      datosActualizar.apellidos = apellidos ? String(apellidos).trim() : null;
    }
    if (cargo !== undefined) {
      datosActualizar.cargo = cargo ? String(cargo).trim() : null;
    }
    if (area !== undefined) {
      datosActualizar.area = area ? String(area).trim() : null;
    }
    if (id_sede !== undefined) {
      datosActualizar.id_sede = id_sede ? Number(id_sede) : null;
    }

    if (passFinal && passFinal.trim() !== "") {
      const salt = await bcrypt.genSalt(10);
      datosActualizar.contrasena = await bcrypt.hash(passFinal, salt);
    }

    const usuarioActualizado = await prisma.usuarios.update({
      where: { id_usuario: idUsuario },
      data: datosActualizar,
    });

    const { contrasena: _, ...usuarioSinPass } = usuarioActualizado;

    return res.json({
      mensaje: "Usuario actualizado correctamente",
      usuario: usuarioSinPass,
    });
  } catch (error) {
    console.error(error);
    if (error.code === "P2025") {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    return res.status(500).json({ error: "Error al actualizar usuario" });
  }
};

const eliminarUsuario = async (req, res) => {
  try {
    const { id } = req.params;
    const idActual = req.user.id || req.user.id_usuario;

    if (Number(id) === Number(idActual)) {
      return res
        .status(400)
        .json({ error: "No puedes eliminar tu propia cuenta." });
    }

    if (!esPlataforma(req.user.rol)) {
      const targetUser = await prisma.usuarios.findUnique({
        where: { id_usuario: Number(id) },
      });
      if (!targetUser || targetUser.id_empresa !== req.user.id_empresa) {
        return res.status(403).json({
          error: "Acceso denegado: El usuario pertenece a otra empresa.",
        });
      }
    }

    await prisma.usuarios.delete({
      where: { id_usuario: parseInt(id, 10) },
    });

    return res.json({ mensaje: "Usuario eliminado correctamente" });
  } catch (error) {
    console.error(error);
    if (error.code === "P2003") {
      return res.status(400).json({
        error:
          "No se puede eliminar: El usuario tiene capacitaciones o registros asociados. Sugerencia: Cambie su estado a 'Inactivo'.",
      });
    }
    if (error.code === "P2025") {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    return res.status(500).json({ error: "Error al eliminar usuario" });
  }
};

const obtenerSolicitudesReset = async (req, res) => {
  try {
    const whereClause = { solicita_reset: true };

    if (!esPlataforma(req.user.rol)) {
      whereClause.id_empresa = req.user.id_empresa;
    }

    const usuarios = await prisma.usuarios.findMany({
      where: whereClause,
      select: {
        id_usuario: true,
        usuario: true,
        nombre: true,
        rol: true,
        fecha_creacion: true,
      },
    });
    return res.json(usuarios);
  } catch (error) {
    console.error("Error en obtenerSolicitudesReset:", error);
    return res.status(500).json({ error: "Error al cargar alertas" });
  }
};

const resetearContrasena = async (req, res) => {
  try {
    const { id } = req.params;
    const { nuevaContrasena } = req.body;

    const user = await prisma.usuarios.findUnique({
      where: { id_usuario: Number(id) },
    });

    if (!user) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    if (!esPlataforma(req.user.rol) && user.id_empresa !== req.user.id_empresa) {
      return res.status(403).json({
        error: "Acceso denegado: El usuario pertenece a otra empresa.",
      });
    }

    const passFinal =
      nuevaContrasena && nuevaContrasena.trim() !== ""
        ? nuevaContrasena
        : user.usuario;

    const salt = await bcrypt.genSalt(10);
    const hash = await bcrypt.hash(passFinal, salt);

    await prisma.usuarios.update({
      where: { id_usuario: Number(id) },
      data: {
        contrasena: hash,
        solicita_reset: false,
      },
    });

    return res.json({ message: "Contraseña actualizada correctamente." });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Error al resetear contraseña" });
  }
};

module.exports = {
  login,
  obtenerUsuarios,
  registrarUsuario,
  actualizarUsuario,
  eliminarUsuario,
  obtenerSolicitudesReset,
  resetearContrasena,
};