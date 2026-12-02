/**
 * Shared scan normalization utility.
 * Ensures fixableCount is always populated for API consumers.
 */
export function normalizeScan(s: any): any {
  if (!s) return null;
  const sObj = s.toObject ? s.toObject() : s;
  return {
    ...sObj,
    fixableCount:
      sObj.fixableCount !== undefined && sObj.fixableCount !== null
        ? sObj.fixableCount
        : sObj.status === 'completed' && sObj.vulnerableCount === 0
        ? 0
        : (sObj.fixableCount ?? 0),
  };
}
