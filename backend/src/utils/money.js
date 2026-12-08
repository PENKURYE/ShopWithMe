// Money is counted in whole cents ("minor" units). Never add prices as decimals.

// roundExtraPrecision is for orders from before v1.6, whose prices could have more than two decimals.
function parseAmountMinor(value, roundExtraPrecision = false) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return null;
  let minor;
  try {
    const fraction = match[2] || '';
    if (!roundExtraPrecision && fraction.length > 2) return null;
    minor = BigInt(match[1]) * 100n + BigInt((fraction + '00').slice(0, 2));
    if (fraction.length > 2 && Number(fraction[2]) >= 5) minor += 1n;
  } catch {
    return null;
  }
  return minor <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(minor) : null;
}

// A price as cents, or null if it isn't one with at most two decimals.
const toMinor = (value) => parseAmountMinor(value);

// bps is hundredths of a percent, so 5% is 500. Rounds half up.
const commissionMinor = (amountMinor, bps) => Math.floor((amountMinor * bps + 5000) / 10000);

// The shop's share from COMMISSION_PERCENT, such as "5" or "2.5".
function commissionBps() {
  const bps = toMinor(process.env.COMMISSION_PERCENT || '0');
  if (bps === null || bps > 10000) throw new Error('COMMISSION_PERCENT must be between 0 and 100, with at most 2 decimals');
  return bps;
}

module.exports = { parseAmountMinor, toMinor, commissionMinor, commissionBps };
