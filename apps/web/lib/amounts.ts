/** For showing only. Sums are made in whole paise, by the functions in @bigday/validation. */
export const showMoney = (amount: string) => Number(amount).toLocaleString('en-IN', { style: 'currency', currency: 'INR' });
export const showNumber = (n: number) => n.toLocaleString('en-IN');
/** Digits only: a stray space would otherwise count as 0. */
export const wholeNumber = (value: unknown) => { const text = String(value ?? '').trim(); return /^\d{1,9}$/.test(text) ? Number(text) : undefined; };
