import { ISchoolSettings } from '../school-settings/school-settings.model';
import { FNIC_LOGO_BASE64 } from '../../assets/fnic-logo';

/**
 * Everything a printed receipt / report needs to look like it belongs to THIS
 * school — resolved from School Settings (name, logo, report-card branding),
 * never hardcoded per customer. FNIC is the one school whose legacy defaults
 * are kept, so its receipts look exactly as they always did.
 */
export interface SchoolBrand {
  name: string;
  shortName: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  motto?: string;
  principalName?: string;
  /** PNG/JPEG bytes, or undefined → the PDF draws a monogram instead. */
  logo?: Buffer;
  seal?: Buffer;
}

const FNIC_NAME = 'Florence Nightingale Inter College';
const FNIC_ADDRESS = 'Tulsi Puram, Triveni Nagar - 2, Triveni Nagar, Lucknow, Uttar Pradesh 226020';

/** Parses `data:image/png;base64,...` — only PNG/JPEG, the formats PDFKit can embed. */
function dataUriToImage(uri?: string): Buffer | undefined {
  if (!uri) return undefined;
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(uri.trim());
  if (!m) return undefined;
  try {
    const buf = Buffer.from(m[2], 'base64');
    return buf.length > 0 ? buf : undefined;
  } catch {
    return undefined;
  }
}

export function resolveSchoolBrand(settings: Pick<ISchoolSettings, 'schoolName' | 'logoUrl' | 'reportCardBranding'> | null | undefined): SchoolBrand {
  const rawName = (settings?.schoolName ?? '').trim();
  const isFnic = !rawName || rawName.toUpperCase() === 'FNIC' || /florence nightingale/i.test(rawName);
  const branding = settings?.reportCardBranding ?? {};

  const name = isFnic ? FNIC_NAME : rawName;
  const logo = dataUriToImage(settings?.logoUrl) ?? (isFnic ? Buffer.from(FNIC_LOGO_BASE64, 'base64') : undefined);

  return {
    name,
    shortName: isFnic ? 'FNIC' : rawName,
    address: branding.address?.trim() || (isFnic ? FNIC_ADDRESS : undefined),
    phone: branding.phone?.trim() || undefined,
    email: branding.email?.trim() || undefined,
    website: branding.website?.trim() || undefined,
    motto: branding.motto?.trim() || undefined,
    principalName: branding.principalName?.trim() || undefined,
    logo,
    seal: dataUriToImage(branding.schoolSealUrl),
  };
}
