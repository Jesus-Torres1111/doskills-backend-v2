
let ExcelJS = null;

const normalizar = (texto) =>
  texto
    ? texto
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
    : "";

const parsearPlanAnualExcel = async (buffer, idEmpresa) => {
  if (!ExcelJS) ExcelJS = require("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheetPlan = workbook.worksheets[0];
  const nuevosPlanes = [];
  const stats = { directos: 0, agrupados: 0, huerfanos: 0, ignorados: 0 };
  let dataStartRow = 0;

  let colIndexes = {
    tema: 0,
    area: 0,
    clasificacion: 0,
    categoria: 0,
    mesesStart: 0,
  };

  sheetPlan.eachRow((row, rowNumber) => {
    if (dataStartRow > 0) return;
    const rowTexts = [];
    row.eachCell({ includeEmpty: true }, (cell, colNumber) => {
      rowTexts.push({
        txt: String(cell.value || "")
          .toLowerCase()
          .trim(),
        col: colNumber,
      });
    });

    const tieneTema = rowTexts.some(
      (x) => x.txt.includes("tema") || x.txt.includes("actividad")
    );
    const tieneArea = rowTexts.some(
      (x) =>
        x.txt.includes("procesos") ||
        x.txt.includes("área") ||
        x.txt.includes("area")
    );

    if (tieneTema && tieneArea) {
      dataStartRow = rowNumber + 1;
      rowTexts.forEach((x) => {
        if (x.txt.includes("tema") || x.txt.includes("actividad"))
          colIndexes.tema = x.col;
        else if (
          x.txt.includes("procesos") ||
          x.txt.includes("área") ||
          x.txt.includes("area")
        )
          colIndexes.area = x.col;
        else if (x.txt.includes("clasificación"))
          colIndexes.clasificacion = x.col;
        else if (
          x.txt.includes("categoría") ||
          x.txt.includes("categoria") ||
          x.txt.includes("eje")
        )
          colIndexes.categoria = x.col;

        if (
          colIndexes.mesesStart === 0 &&
          (x.txt.includes("ene") || x.txt.includes("jan"))
        )
          colIndexes.mesesStart = x.col;
      });
    }
  });

  if (colIndexes.tema === 0) {
    dataStartRow = 12;
    colIndexes = {
      tema: 2,
      area: 5,
      clasificacion: 3,
      categoria: 4,
      mesesStart: 8,
    };
  }

  const blacklist = [
    "tema",
    "temas",
    "actividad",
    "actividades",
    "area",
    "areas",
    "area/procesos",
    "procesos",
    "proceso",
    "responsable",
    "clasificacion",
    "mes",
  ];

  sheetPlan.eachRow((row, rowNumber) => {
    if (rowNumber < dataStartRow) return;

    const temaExcel =
      colIndexes.tema > 0 ? row.getCell(colIndexes.tema).text?.trim() : null;
    const areaNombre =
      colIndexes.area > 0 ? row.getCell(colIndexes.area).text?.trim() : null;
    const temaCheck = normalizar(temaExcel || "");
    const areaCheck = normalizar(areaNombre || "");

    if (
      !temaExcel ||
      temaExcel.length < 3 ||
      !areaNombre ||
      blacklist.includes(temaCheck) ||
      blacklist.includes(areaCheck)
    ) {
      stats.ignorados++;
      return;
    }

    const clasificacion =
      colIndexes.clasificacion > 0
        ? row.getCell(colIndexes.clasificacion).text?.trim() || "Capacitación"
        : "Capacitación";

    let categoriaFinal =
      colIndexes.categoria > 0
        ? row.getCell(colIndexes.categoria).text?.trim()
        : "Otros";
    if (!categoriaFinal || categoriaFinal === "null") categoriaFinal = "Otros";

    let mesDetectado = "Por Definir";
    if (colIndexes.mesesStart > 0) {
      for (let i = 0; i < 12; i++) {
        const cell = row.getCell(colIndexes.mesesStart + i);
        if (
          (cell.value && String(cell.value).trim()) ||
          (cell.fill && cell.fill.type === "pattern")
        ) {
          mesDetectado = "Programado";
          break;
        }
      }
    }

    nuevosPlanes.push({
      id_empresa: idEmpresa,
      tema: temaExcel,
      objetivo: `Original: ${temaExcel}`,
      temario: "Tema Específico",
      areas_objetivo: areaNombre,
      mes_programado: mesDetectado,
      clasificacion,
      categoria: categoriaFinal,
    });
  });

  return { nuevosPlanes, stats };
};

module.exports = { parsearPlanAnualExcel, normalizar };