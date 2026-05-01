import PDFDocument from 'pdfkit';
import { Readable } from 'stream';

interface CasoData {
  codigo_caso: string;
  ruta_atencion: string;
  estado: string;
  sector_geografico: string;
  municipio?: string;
  barrio?: string;
  fecha_evento?: string;
  fecha_creacion: string;
  creado_por: string;
  persona_nombre?: string;
  persona_tipo_doc?: string;
  persona_num_doc?: string;
  persona_fecha_nac?: string;
  persona_sexo?: string;
  persona_genero?: string;
  persona_etnia?: string;
}

const BRAND_COLOR = '#1a5f7a';
const ACCENT_COLOR = '#e8f4f8';

/**
 * Genera el PDF de ficha de notificación de un caso.
 * Retorna un Buffer con el contenido del PDF.
 */
export async function generarFichaPDF(caso: CasoData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // ─── ENCABEZADO ────────────────────────────────────────────────
    doc.rect(0, 0, doc.page.width, 100).fill(BRAND_COLOR);
    doc
      .fillColor('white')
      .fontSize(22)
      .font('Helvetica-Bold')
      .text('CLINICAL SLATE', 50, 25);

    doc
      .fontSize(11)
      .font('Helvetica')
      .text('Secretaría de Salud Municipal', 50, 52)
      .text('Ficha de Notificación de Caso', 50, 68);

    // Código de caso en esquina superior derecha
    doc
      .fontSize(10)
      .text(caso.codigo_caso, doc.page.width - 180, 38, { width: 130, align: 'right' })
      .fontSize(8)
      .text(new Date(caso.fecha_creacion).toLocaleDateString('es-CO'), doc.page.width - 180, 55, { width: 130, align: 'right' });

    doc.moveDown(4);

    // ─── SECCIÓN: INFORMACIÓN DEL CASO ─────────────────────────────
    renderSeccion(doc, 'INFORMACIÓN DEL CASO');
    renderCampo(doc, 'Ruta de Atención', formatRuta(caso.ruta_atencion));
    renderCampo(doc, 'Estado', caso.estado);
    renderCampo(doc, 'Sector Geográfico', caso.sector_geografico);
    if (caso.municipio) renderCampo(doc, 'Municipio', caso.municipio);
    if (caso.barrio) renderCampo(doc, 'Barrio', caso.barrio);
    if (caso.fecha_evento) renderCampo(doc, 'Fecha del Evento', new Date(caso.fecha_evento).toLocaleDateString('es-CO'));
    renderCampo(doc, 'Registrado por', caso.creado_por);

    doc.moveDown(0.5);

    // ─── SECCIÓN: PERSONA AFECTADA ──────────────────────────────────
    if (caso.persona_nombre) {
      renderSeccion(doc, 'PERSONA AFECTADA');
      renderCampo(doc, 'Nombre', caso.persona_nombre);
      if (caso.persona_tipo_doc && caso.persona_num_doc) {
        renderCampo(doc, 'Documento', `${caso.persona_tipo_doc}: ${caso.persona_num_doc}`);
      }
      if (caso.persona_fecha_nac) renderCampo(doc, 'Fecha de Nacimiento', new Date(caso.persona_fecha_nac).toLocaleDateString('es-CO'));
      if (caso.persona_sexo)      renderCampo(doc, 'Sexo', caso.persona_sexo);
      if (caso.persona_genero)    renderCampo(doc, 'Género', caso.persona_genero);
      if (caso.persona_etnia)     renderCampo(doc, 'Etnia/Pertenencia étnica', caso.persona_etnia);
    }

    doc.moveDown(0.5);

    // ─── PIE DE PÁGINA ───────────────────────────────────────────────
    const bottomY = doc.page.height - 60;
    doc
      .rect(0, bottomY, doc.page.width, 60)
      .fill(ACCENT_COLOR);

    doc
      .fillColor('#666')
      .fontSize(8)
      .font('Helvetica')
      .text(
        'Documento generado automáticamente por el Sistema Clinical Slate. ' +
        'Contiene información confidencial de salud pública. ' +
        `Generado: ${new Date().toLocaleString('es-CO')}`,
        50,
        bottomY + 10,
        { width: doc.page.width - 100, align: 'center' }
      );

    doc.end();
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────

function renderSeccion(doc: PDFKit.PDFDocument, titulo: string): void {
  doc
    .rect(50, doc.y, doc.page.width - 100, 24)
    .fill(BRAND_COLOR);
  doc
    .fillColor('white')
    .fontSize(11)
    .font('Helvetica-Bold')
    .text(titulo, 58, doc.y - 18);
  doc.moveDown(1.2);
}

function renderCampo(doc: PDFKit.PDFDocument, etiqueta: string, valor: string): void {
  const y = doc.y;
  doc
    .fillColor('#333')
    .fontSize(9)
    .font('Helvetica-Bold')
    .text(etiqueta + ':', 58, y, { continued: false });

  doc
    .font('Helvetica')
    .fillColor('#111')
    .text(valor || '—', 200, y);

  doc.moveDown(0.4);
}

function formatRuta(ruta: string): string {
  const map: Record<string, string> = {
    VIOLENCIA:              'Violencia',
    SUSTANCIAS_PSICOACTIVAS:'Sustancias Psicoactivas',
    CONDUCTA_SUICIDA:       'Conducta Suicida',
  };
  return map[ruta] ?? ruta;
}
