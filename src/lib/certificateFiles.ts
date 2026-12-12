import { durationLabel } from '../../shared/durationLabel';
import QRCode from 'qrcode';
import type { CertificateData } from '../../shared/certificates';

const ink = '#112b50',
  teal = '#006c69',
  gold = '#b88836',
  muted = '#455e76';
const font = '"IBM Plex Sans Arabic", Tahoma, Arial, sans-serif';
const width = 2240,
  height = 1584,
  mid = width / 2;

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob?.size && blob.type === type ? resolve(blob) : reject(new Error('Image encoding failed'))),
      type,
      0.97,
    ),
  );
}

function draw(ctx: CanvasRenderingContext2D, data: CertificateData) {
  const rule = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
  };
  const text = (s: string, y: number, size: number, color = ink, x = mid, max = 1830, weight = 700) => {
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `${weight} ${size}px ${font}`;
    const natural = ctx.measureText(s).width;
    if (natural > max) ctx.font = `${weight} ${Math.max(28, Math.floor((size * max) / natural))}px ${font}`;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, max);
  };
  rule(0, 0, width, height, '#fffefa');
  ctx.strokeStyle = teal;
  ctx.lineWidth = 11;
  ctx.strokeRect(41, 41, width - 82, height - 82);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(67, 67, width - 134, height - 134);
  for (const sx of [1, -1])
    for (const sy of [1, -1]) {
      ctx.save();
      ctx.translate(sx > 0 ? 0 : width, sy > 0 ? 0 : height);
      ctx.scale(sx, sy);
      rule(86, 86, 188, 5, gold);
      rule(86, 86, 5, 188, gold);
      ctx.translate(125, 125);
      ctx.rotate(Math.PI / 4);
      rule(-11, -11, 22, 22, teal);
      ctx.restore();
    }
  ctx.save();
  ctx.translate(mid, 187);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 73, 0, Math.PI * 2);
  ctx.stroke();
  for (let i = 0; i < 32; i++) {
    rule(-2, -72, 4, i % 4 ? 7 : 15, gold);
    ctx.rotate(Math.PI / 16);
  }
  ctx.rotate(0.49);
  for (const color of [teal, gold]) {
    ctx.beginPath();
    ctx.moveTo(0, -60);
    ctx.lineTo(-18, 0);
    ctx.lineTo(18, 0);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.rotate(Math.PI);
  }
  ctx.restore();
  if (data.demo) text('نموذج تجريبي لا يُثبت الحضور', 174, 37, '#97480a', 515, 640);
  text(data.school, 319, 53, teal);
  text('شهادة حضور', 456, 112);
  text('تُمنح هذه الشهادة للأستاذة', 602, 48, muted, mid, 1500, 400);
  text(data.name, 720, 90, teal);
  rule(750, 812, 740, 3, gold);
  text('لحضورها الورشة التفاعلية', 889, 47, muted, mid, 1500, 400);
  text('«' + data.title + '»', 986, 59);
  text(
    [data.sessionDate, `مدة الورشة ${durationLabel(data.minutes)}`].filter(Boolean).join('     •     '),
    1082,
    41,
    muted,
  );
  const signature = (x: number, role: string, name: string) => {
    text(role, 1278, 40, muted, x, 630, 400);
    text(name, 1364, 47, ink, x, 640);
  };
  signature(1740, data.role, data.presenter);
  if (data.principal) signature(500, 'مديرة المدرسة', data.principal);

  // An integral pixel grid with a four-module quiet zone survives printing and JPEG export.
  const modules = QRCode.create(data.url, { errorCorrectionLevel: 'M' }).modules;
  const unit = Math.floor(275 / (modules.size + 8));
  const left = Math.round(mid - (modules.size * unit) / 2);
  const top = Math.round(1280 - (modules.size * unit) / 2);
  rule(mid - 138, 1142, 276, 276, '#fff');
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) rule(left + col * unit, top + row * unit, unit, unit, ink);
    }
  ctx.font = 'bold 37px monospace';
  ctx.direction = 'ltr';
  ctx.fillStyle = ink;
  ctx.fillText(data.code, mid, 1456, 1300);
}

// Render independently of viewport, CSS filters, external image requests and the print dialog.
export async function prepareImage(data: CertificateData) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    if (document.fonts) {
      await Promise.race([
        Promise.all([400, 700].map((w) => document.fonts.load(`${w} 48px ${font}`, 'شهادة'))).catch(() => {}),
        new Promise((resolve) => setTimeout(resolve, 3500)),
      ]);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    draw(ctx, data);
    const png = await encode(canvas, 'image/png');
    const jpeg = await encode(canvas, 'image/jpeg').catch(() => null);
    return { png, jpeg };
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export async function preparePdf(jpeg: Blob, data: CertificateData) {
  const { PDFDocument, PDFName, PDFString, PageSizes } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle('البوصلة التربوية • ' + data.code);
  const page = pdf.addPage([PageSizes.A4[1], PageSizes.A4[0]]);
  const { width: w, height: h } = page.getSize();
  page.drawImage(await pdf.embedJpg(await jpeg.arrayBuffer()), { x: 0, y: 0, width: w, height: h });
  const link = pdf.context.register(
    pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: [w * 0.39, h * 0.055, w * 0.61, h * 0.28],
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(data.url) },
    }),
  );
  page.node.set(PDFName.of('Annots'), pdf.context.obj([link]));
  return new Blob([new Uint8Array(await pdf.save())], { type: 'application/pdf' });
}
