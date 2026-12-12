
const prisma = require("../utils/db");
const { uploadFromBuffer } = require("../utils/uploadToFirebase");

const subirArchivosCapacitacion = async ({
  idCapacitacion,
  idEmpresa,
  files,
  participantes,
}) => {
  if (!files) return { urlFirma: null, documentos: [] };

  let urlFirma = null;
  const documentos = [];

  if (files["expositor_firma"]?.[0]) {
    const firmaFile = files["expositor_firma"][0];
    const folder = `empresas/empresa_${idEmpresa}/capacitaciones/cap_${idCapacitacion}/firma_expositor`;
    const res = await uploadFromBuffer(
      firmaFile.buffer,
      folder,
      firmaFile.originalname
    );
    urlFirma = res.secure_url;

    await prisma.capacitaciones.update({
      where: { id_capacitacion: idCapacitacion },
      data: { expositor_firma: urlFirma },
    });
  }

  if (files["evidencias"]?.length > 0) {
    const folder = `empresas/empresa_${idEmpresa}/capacitaciones/cap_${idCapacitacion}/evidencias`;
    for (const file of files["evidencias"]) {
      const res = await uploadFromBuffer(
        file.buffer,
        folder,
        file.originalname
      );
      documentos.push({
        id_capacitacion: idCapacitacion,
        url: res.secure_url,
        tipo: "EVIDENCIA_FOTO",
      });
    }

    if (documentos.length > 0) {
      await prisma.documentos.createMany({ data: documentos });
    }
  }

  if (files["firmas_participantes"]?.length > 0) {
    const folder = `empresas/empresa_${idEmpresa}/capacitaciones/cap_${idCapacitacion}/firmas_participantes`;
    const actualizaciones = [];

    for (const file of files["firmas_participantes"]) {
      const partes = file.originalname.split("_");
      const indexFront = parseInt(partes[0], 10);
      const nombreReal = file.originalname.substring(partes[0].length + 1);
      const participante = participantes[indexFront];
      if (!participante?.dni) continue;

      const res = await uploadFromBuffer(file.buffer, folder, nombreReal);
      actualizaciones.push(
        prisma.participantes.updateMany({
          where: {
            id_capacitacion: idCapacitacion,
            dni: String(participante.dni).trim(),
          },
          data: { firma_url: res.secure_url },
        })
      );
    }

    await Promise.all(actualizaciones);
  }

  return { urlFirma, documentos };
};

module.exports = { subirArchivosCapacitacion };