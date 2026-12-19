/** Last ten digits of an Indian number, or null when there are not ten. */
export function tenDigits(phone?: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10);
  return digits.length === 10 ? digits : null;
}

/** "98000 00304" */
export const prettyPhone = (digits: string) => `${digits.slice(0, 5)} ${digits.slice(5)}`;

export const telLink = (digits: string) => `tel:+91${digits}`;

export const whatsappLink = (digits: string, message?: string) =>
  `https://wa.me/91${digits}${message ? `?text=${encodeURIComponent(message)}` : ''}`;
