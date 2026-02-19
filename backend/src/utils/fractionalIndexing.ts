const MIDPOINT = 0.5;
const MIN_INCREMENT = 0.0000000001;
const MAX_DECIMALS = 10;

export function generateFractionalIndex(
  beforeIndex: string | null,
  afterIndex: string | null
): string {
  if (beforeIndex === null && afterIndex === null) {
    return MIDPOINT.toFixed(MAX_DECIMALS).replace(/\.?0+$/, '');
  }
  
  if (beforeIndex === null) {
    const after = parseFloat(afterIndex);
    const newIndex = after / 2;
    return formatIndex(newIndex);
  }
  
  if (afterIndex === null) {
    const before = parseFloat(beforeIndex);
    const newIndex = before + MIDPOINT;
    return formatIndex(newIndex);
  }
  
  const before = parseFloat(beforeIndex);
  const after = parseFloat(afterIndex);
  
  if (before >= after) {
    const newIndex = before + MIN_INCREMENT;
    return formatIndex(newIndex);
  }
  
  const mid = (before + after) / 2;
  
  if (after - before < MIN_INCREMENT * 2) {
    const newIndex = before + MIN_INCREMENT;
    return formatIndex(newIndex);
  }
  
  return formatIndex(mid);
}

function formatIndex(index: number): string {
  return index.toFixed(MAX_DECIMALS).replace(/\.?0+$/, '');
}

export function getInitialOrder(): string {
  return MIDPOINT.toFixed(MAX_DECIMALS).replace(/\.?0+$/, '');
}
