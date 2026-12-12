const XLSX = require("xlsx");
const prisma = require("../utils/db");

const normalizarTexto = (val) =>
  String(val || "")
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "");

const extraerHojaValida = (workbook) => {
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    const tempRawData = XLSX.utils.sheet_to_json(sheet, { header: 1 });
    if (tempRawData.length < 2) continue;

    const tempHeaders = tempRawData[0].map(normalizarTexto);
    const tieneDNI = tempHeaders.some((h) =>
      ["dni", "documento", "codigogeneral"].some((k) => h.includes(k))
    );
    const tieneNombres = tempHeaders.some((h) =>
      ["nombre", "apellido", "colaborador"].some((k) => h.includes(k))
    );
    const esTablaDinamica = tempHeaders.some(
      (h) => h.includes("cuenta") || h.includes("etiquetas")
    );

    if (tieneDNI && tieneNombres && !esTablaDinamica) {
      return { rawData: tempRawData, headers: tempHeaders };
    }
  }
  return null;
};

const parsearNombresYApellidos = (row, cols) => {
  let nombres = "SIN NOMBRE";
  let apellidos = "SIN APELLIDO";

  if (cols.idxUnido !== -1 && row[cols.idxUnido]) {
    const partes = String(row[cols.idxUnido])
      .trim()
      .split(" ")
      .filter(Boolean);
    if (partes.length >= 4) {
      apellidos = `${partes[0]} ${partes[1]}`;
      nombres = partes.slice(2).join(" ");
    } else if (partes.length === 3) {
      apellidos = `${partes[0]} ${partes[1]}`;
      nombres = partes[2];
    } else if (partes.length === 2) {
      apellidos = partes[0];
      nombres = partes[1];
    } else {
      apellidos = partes[0] || "SIN APELLIDO";
    }
    return { nombres, apellidos };
  }

  if (cols.idxNombres !== -1) {
    nombres = String(row[cols.idxNombres] || "SIN NOMBRE").trim();
  }

  if (cols.idxPaterno !== -1 && cols.idxMaterno !== -1) {
    apellidos = `${String(row[cols.idxPaterno] || "").trim()} ${String(
      row[cols.idxMaterno] || ""
    ).trim()}`.trim();
  } else if (cols.idxApellidos !== -1) {
    apellidos = String(row[cols.idxApellidos] || "").trim();
    if (!apellidos && cols.idxNombres !== -1) {
      const completo = String(row[cols.idxNombres]).trim();
      if (completo.includes(",")) {
        apellidos = completo.split(",")[0].trim();
        nombres = completo.split(",")[1].trim();
      }
    }
  } else if (cols.idxPaterno !== -1) {
    apellidos = String(row[cols.idxPaterno] || "").trim();
  }

  return {
    nombres: nombres || "SIN NOMBRE",
    apellidos: apellidos || "SIN APELLIDO",
  };
};

const procesarExcelTrabajadores = async (buffer, empresaDestino) => {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const hoja = extraerHojaValida(workbook);

  if (!hoja) {
    const err = new Error("No se encontró una hoja válida con DNI y nombres.");
    err.status = 400;
    throw err;
  }

  const { rawData, headers } = hoja;
  const findCol = (keys) =>
    headers.findIndex((h) => keys.some((k) => h.includes(k)));

  const cols = {
    idxDNI: findCol(["dni", "documento", "cedula", "codigogeneral"]),
    idxArea: findCol(["area", "unidad", "departamento", "seccion", "subplanilla"]),
    idxCargo: findCol(["cargo", "puesto", "ocupacion"]),
    idxGenero: findCol(["genero", "sexo"]),
    idxCategoria: findCol(["categoria", "grupo", "comite"]),
    idxNombres: findCol(["nombres", "nombre", "colaborador"]),
    idxApellidos: findCol(["apellidos", "apellido"]),
    idxPaterno: findCol(["paterno"]),
    idxMaterno: findCol(["materno"]),
    idxUnido: findCol(["apellidosynombres", "nombresyapellidos"]),
  };

  if (cols.idxDNI === -1) {
    const err = new Error("No se encontró la columna DNI en el archivo.");
    err.status = 400;
    throw err;
  }

  const trabajadoresMap = new Map();

  for (let i = 1; i < rawData.length; i++) {
    const row = rawData[i];
    if (!row || row.length === 0) continue;

    let dni = row[cols.idxDNI];
    if (dni) dni = String(dni).replace(/\D/g, "").padStart(8, "0");
    if (!dni || dni.length < 8) continue;

    const { nombres, apellidos } = parsearNombresYApellidos(row, cols);
    const area =
      cols.idxArea !== -1 && row[cols.idxArea]
        ? String(row[cols.idxArea]).trim()
        : "General";
    const cargo =
      cols.idxCargo !== -1 && row[cols.idxCargo]
        ? String(row[cols.idxCargo]).trim()
        : "Trabajador";
    const categoria =
      cols.idxCategoria !== -1 && row[cols.idxCategoria]
        ? String(row[cols.idxCategoria]).trim()
        : null;

    let generoExtraido = null;
    if (cols.idxGenero !== -1 && row[cols.idxGenero]) {
      const gRaw = String(row[cols.idxGenero]).toUpperCase().trim();
      generoExtraido = gRaw.startsWith("F") || gRaw.includes("MUJER") ? "F" : "M";
    }

    if (trabajadoresMap.has(dni)) {
      const prev = trabajadoresMap.get(dni);
      if (area !== "General") prev.area = area;
      if (cargo !== "Trabajador") prev.cargo = cargo;
      if (categoria) prev.categoria = categoria;
      if (nombres !== "SIN NOMBRE") prev.nombres = nombres;
      if (apellidos !== "SIN APELLIDO") prev.apellidos = apellidos;
      if (generoExtraido) prev.genero = generoExtraido;
    } else {
      trabajadoresMap.set(dni, {
        dni,
        nombres,
        apellidos,
        area,
        cargo,
        genero: generoExtraido || "M",
        categoria,
      });
    }
  }

  let procesados = 0;
  let errores = 0;

  for (const [dni, data] of trabajadoresMap.entries()) {
    try {
      await prisma.trabajadores.upsert({
        where: { dni },
        update: {
          nombres: data.nombres,
          apellidos: data.apellidos,
          area: data.area,
          cargo: data.cargo,
          genero: data.genero,
          categoria: data.categoria,
          estado: true,
        },
        create: {
          ...data,
          estado: true,
          id_empresa: empresaDestino,
        },
      });
      procesados++;
    } catch {
      errores++;
    }
  }

  return {
    mensaje: "Importación finalizada",
    procesados,
    errores,
    totalLeidos: trabajadoresMap.size,
  };
};

module.exports = { procesarExcelTrabajadores };