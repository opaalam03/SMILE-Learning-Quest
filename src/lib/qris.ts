export interface QrisSettingsData {
  danaAccountName: string;
  danaNumber: string;
  nominalText: string;
  nominalAmount: number;
  masterWaNumber: string;
  qrisImageDataUrl: string;
  updatedAt?: string;
}

export interface TopupCodeRecord {
  code: string;
  nominal: number;
  label: string;
  status: 'unused' | 'assigned' | 'active';
  assignedToName: string;
  assignedToWa: string;
  reportId: string;
  redeemedByUid: string;
  redeemedByEmail: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface TopupReportRecord {
  id: string;
  uid: string;
  senderName: string;
  senderEmail: string;
  studentSlot: string;
  waNumber: string;
  note?: string;
  baseNominal: number;
  uniqueNominal: number;
  status: 'pending' | 'ready_to_send' | 'active' | 'rejected';
  assignedCode: string;
  waSent: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export const DEFAULT_QRIS_SETTINGS: QrisSettingsData = {
  danaAccountName: 'Admin SMILE Learning Quest',
  danaNumber: '+6285117662883',
  nominalText: 'Rp 30.000 (Akses Permanen Seluruh Level 4–10)',
  nominalAmount: 30000,
  masterWaNumber: '+6285117662883',
  qrisImageDataUrl: '',
};

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a permanent single-use activation code in the compact format:
 * SML-XXX-XXX-XXX (9 random unambiguous alphanumeric chars, >35 trillion combinations).
 */
export function generatePermanentCode(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  const pick = (offset: number) => {
    let s = '';
    for (let i = 0; i < 3; i++) {
      s += CODE_CHARS[bytes[offset + i] % CODE_CHARS.length];
    }
    return s;
  };
  return `SML-${pick(0)}-${pick(3)}-${pick(6)}`;
}

export function isValidSlqCodeFormat(rawCode: string): boolean {
  const cleaned = String(rawCode || '').trim().toUpperCase();
  return /^SML-[A-Z0-9]{3}-[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(cleaned);
}

export function normalizeWaNumber(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export async function computeWaDispatchKey(waRaw: string): Promise<string> {
  const normalized = normalizeWaNumber(waRaw);
  if (normalized.length < 8 || typeof crypto === 'undefined' || !crypto.subtle) {
    return '';
  }
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`smile_wa:${normalized}`),
  );
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function getWaSuffixDetails(waRaw: string): {
  hasEnoughDigits: boolean;
  suffixNumber: number;
  suffixPadded: string;
} {
  const digits = String(waRaw || '').replace(/\D/g, '');
  if (digits.length >= 3) {
    const rawTail = digits.slice(-3);
    const num = Number(rawTail);
    const suffixNumber = Number.isFinite(num) && num > 0 ? num : 100;
    const suffixPadded = num > 0 ? rawTail : '100';
    return { hasEnoughDigits: true, suffixNumber, suffixPadded };
  }
  return { hasEnoughDigits: false, suffixNumber: 789, suffixPadded: '789' };
}

export function extractWaSuffix3(waRaw: string): number {
  return getWaSuffixDetails(waRaw).suffixNumber;
}

export function computeUniqueNominal(baseAmount: number, waRaw: string): number {
  const base = Math.max(1000, Math.round(baseAmount || 30000));
  const suffix = extractWaSuffix3(waRaw);
  return base + suffix;
}

export function formatRupiah(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount || 0)).toLocaleString('id-ID')}`;
}

export function formatReportTimestamp(ms: number): string {
  if (!ms) return '-';
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function buildWhatsAppLink(phoneRaw: string, message: string): string {
  const phone = normalizeWaNumber(phoneRaw);
  if (!phone) return '';
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export function buildBuyerCodeMessage(params: {
  buyerName: string;
  code: string;
  nominal: number;
  note?: string;
}): string {
  return [
    `Halo ${params.buyerName || 'Penjelajah'}, pembayaran Top-Up SMILE LEARNING QUEST (${formatRupiah(params.nominal)}) telah diverifikasi oleh Admin.`,
    ...(params.note ? [`Keterangan: ${params.note}`] : []),
    '',
    'Kode Aktivasi Permanen Level 4–10 Anda:',
    `*${params.code}*`,
    '',
    'Masukkan kode tersebut pada menu Buka Akses Level 4–10 di dalam game. Kode berlaku permanen (1x pakai untuk akun Anda). Terima kasih!',
  ].join('\n');
}

export function buildAdminProofMessage(params: {
  reportId?: string;
  senderName: string;
  senderEmail: string;
  studentName?: string;
  waNumber: string;
  baseNominal?: number;
  uniqueNominal: number;
  note?: string;
}): string {
  const baseNom = Math.max(1000, Math.round(params.baseNominal || 30000));
  const cleanReportId = params.reportId?.trim() || '(otomatis terisi setelah kirim laporan)';
  const cleanStudentName = params.studentName?.trim() || params.senderName || 'Pemain';
  return [
    'KONFIRMASI TELAH TRANSFER TOP-UP SMILE',
    `ID Laporan SMILE: ${cleanReportId}`,
    `Nama Pengirim DANA: ${params.senderName || 'Nama Pengirim'}`,
    `Email Akun Google: ${params.senderEmail || 'email@gmail.com'}`,
    `Nama Murid: ${cleanStudentName}`,
    `Nomor WhatsApp Pengirim: ${params.waNumber || '08xxxxxxxxxx'}`,
    `Nominal Transfer Unik: ${formatRupiah(params.uniqueNominal)}`,
    ...(params.note ? [`Keterangan: ${params.note}`] : []),
    `Saya sudah transfer DANA (nominal ${formatRupiah(baseNom)} + 3 angka terakhir nomor WA) dan laporan sudah tercatat di sistem SMILE. Saya lampirkan juga Screenshot (SS) bukti transfer pada chat ini. Mohon persetujuan & Kode Sandi Permanen SMILE. Terima kasih.`,
  ].join('\n');
}

export async function compressQrisImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar QRIS.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak valid. Gunakan JPG, PNG, atau WEBP.'));
      img.onload = () => {
        const maxSide = 560;
        let width = img.naturalWidth || img.width;
        let height = img.naturalHeight || img.height;
        if (width > maxSide || height > maxSide) {
          if (width >= height) {
            height = Math.round((height * maxSide) / width);
            width = maxSide;
          } else {
            width = Math.round((width * maxSide) / height);
            height = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser gagal memproses gambar QRIS.'));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        let dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 300000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.65);
        }
        if (dataUrl.length > 340000) {
          reject(new Error('Ukuran gambar terlalu besar setelah kompresi. Gunakan gambar lebih kecil.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const TAPPI_REVOKE_UID = 'chbSC5JiYWP19lNMWiYrObsSPFD2';
export const TAPPI_REVOKE_EMAIL = 'tappitandi12@admin.smk.belajar.id';
export const TAPPI_REVOKE_CUTOFF_MS = 1797084720000;
export const TAPPI_REVOKED_REPORT_IDS = new Set([
  'dana_19vr14wb_1797082759603',
  'dana_qb2qqqg0_1797081748854',
  'dana_yfj8wdtq_1797080060973',
  'dana_epu7kyvm_1797080057071',
  'dana_g0ddel7h_1797080056436',
  'dana_5zj9oc31_1797079804731',
]);

export function isTappiLegacyRevokedAccount(uid?: string | null, email?: string | null): boolean {
  const cleanUid = String(uid || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  return cleanUid === TAPPI_REVOKE_UID || cleanEmail === TAPPI_REVOKE_EMAIL;
}

export function isRevokedLegacyTappiTimestamp(ms: number): boolean {
  return !ms || ms < TAPPI_REVOKE_CUTOFF_MS;
}

