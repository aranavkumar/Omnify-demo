export function score(names, actual, pred){
  const matrix=names.map(()=>names.map(()=>0));
  for(let i=0;i<pred.length;i++)matrix[actual[i]][pred[i]]++;
  const perClass=names.map((name,i)=>{
    const TP=matrix[i][i],support=matrix[i].reduce((a,b)=>a+b),calls=matrix.reduce((a,b)=>a+b[i],0);
    return {name,support,calls,precision:TP/(calls||1),recall:TP/(support||1),f1:2*TP/((support+calls)||1)};
  });
  return {macro_f1:perClass.reduce((s,r)=>s+r.f1,0)/names.length,accuracy:matrix.reduce((s,r,i)=>s+r[i],0)/pred.length,perClass,matrix};
}
