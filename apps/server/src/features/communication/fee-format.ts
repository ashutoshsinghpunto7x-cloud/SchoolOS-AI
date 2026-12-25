/** 4500 → "4,500", 125000.5 → "1,25,000.50". No ₹ sign: the templates carry it. */
export function formatFeeAmount(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  return rounded.toLocaleString('en-IN', {
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
    maximumFractionDigits: 2,
  });
}

/** "20 Dec 2026", on the school's (IST) calendar. */
export function formatFeeDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
  });
}
