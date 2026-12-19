export function urgent(explicit,label,risk,policy) {
  return explicit===true || label==='Emergency' || risk>policy.threshold;
}
