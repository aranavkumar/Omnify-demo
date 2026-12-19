// Public demo values only. A local role selection is not production authentication.
export const demoEmployeeId='TPCODL-10427';
export function employeeLogin(input){
  if(typeof input?.employeeId!=='string'||input.employeeId.trim().toUpperCase()!==demoEmployeeId||
      input.password!=='123')return null;
  return {id:demoEmployeeId};
}
