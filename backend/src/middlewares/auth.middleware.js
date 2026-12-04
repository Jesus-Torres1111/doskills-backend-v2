const logger = require("../utils/logger");
const jwt = require("jsonwebtoken");

const ROLES = {
  SUPER_ADMIN: "SUPER_ADMIN",
  SOPORTE: "SOPORTE",

  ADMINISTRADOR: "ADMINISTRADOR",
  RRHH: "RRHH",
  CAPACITADOR: "CAPACITADOR",
  SUPERVISOR: "SUPERVISOR",
  AUDITOR: "AUDITOR",
};

const ROLES_PLATAFORMA = [ROLES.SUPER_ADMIN, ROLES.SOPORTE];
const ROLES_EMPRESA = [
  ROLES.ADMINISTRADOR,
  ROLES.RRHH,
  ROLES.CAPACITADOR,
  ROLES.SUPERVISOR,
  ROLES.AUDITOR,
];

const normalizarRol = (rol = "") =>
  String(rol)
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_");

const verificarToken = (req, res, next) => {
  const authHeader = req.headers["authorization"];
  const tokenHeader = authHeader && authHeader.split(" ")[1];
  const tokenCookie = req.cookies?.token;

  const token = tokenHeader || tokenCookie;

  if (!token) {
    logger.warn(`Intento de acceso denegado a ${req.originalUrl}: Sin token`);
    return res.status(401).json({ error: "Acceso denegado: No hay token" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = decoded;
    next();
  } catch (error) {
    logger.error(`Token inválido o expirado en ${req.originalUrl}`);
    return res.status(401).json({ error: "Token inválido o expirado" });
  }
};

const verificarRol = (...rolesPermitidos) => {
  const permitidos = rolesPermitidos.map(normalizarRol);

  return (req, res, next) => {
    if (!req.user || !req.user.rol) {
      return res.status(401).json({ error: "Usuario no autenticado" });
    }

    const rolUsuario = normalizarRol(req.user.rol);

    if (rolUsuario === ROLES.SUPER_ADMIN) {
      return next();
    }

    if (!permitidos.includes(rolUsuario)) {
      logger.warn(
        `Acceso denegado a ${req.originalUrl} para rol ${req.user.rol} (requiere: ${permitidos.join(", ")})`
      );
      return res.status(403).json({
        error: "No tienes permisos suficientes para realizar esta acción",
      });
    }

    next();
  };
};

module.exports = {
  ROLES,
  ROLES_PLATAFORMA,
  ROLES_EMPRESA,
  normalizarRol,
  verificarToken,
  verificarRol,
};