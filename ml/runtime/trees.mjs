// Inference for the finite, numeric tree subset emitted by ml/train.py.
// JSON arrays keep split order, leaf indices and the native threshold convention.
export function encode(spec,x,previous){
  const a=x.complaint_time.split(':').map(Number);
  a.push(new Date(x.complaint_date).getUTCDay(),Number(x.complaint_date.slice(-2)),previous);
  const codes={};
  for(const k of spec.columns.slice(6)){
    codes[k]=spec.vocab[k].indexOf(x[k]);
    a.push(codes[k]);
  }
  for(const [k,i] of spec.flags)a.push(Number(codes[k]===i));
  return Float32Array.from(a);
}
export function predictTrees(ensemble,row){
  const {kind,trees,base}=ensemble;
  const out=base.slice(),n=out.length;
  if(kind==='catboost'){
    for(const [splits,values] of trees){
      let leaf=0;
      for(let j=0;j<splits.length;j++){
        const s=splits[j];
        if(row[s[0]]>s[1])leaf|=1<<j;
      }
      for(let c=0;c<n;c++)out[c]+=values[leaf*n+c];
    }
  }else{
    const strict=kind==='xgboost';
    for(let i=0;i<trees.length;i++){
      let node=trees[i];
      while(Array.isArray(node)){
        const value=row[node[0]];
        node=(strict?value<node[1]:value<=node[1])?node[2]:node[3];
      }
      out[i%n]+=node;
    }
  }
  return out;
}
export function validTrees(m){
  const {kind,trees,base}=m.ensemble,n=m.classes.length;
  const {columns,flags,vocab,reference}=m.features;
  const width=columns.length+flags.length;
  const split=s=>Number.isInteger(s[0])&&s[0]>=0&&s[0]<width&&Number.isFinite(s[1]);
  const binary=t=>Number.isFinite(t)||(Array.isArray(t)&&t.length===4&&split(t)&&binary(t[2])&&binary(t[3]));
  if(base.length!==n||!base.every(Number.isFinite)||!trees.length||
     reference.length!==width||!reference.every(Number.isFinite)||
     !columns.slice(6).every(k=>Array.isArray(vocab[k]))||
     !flags.every(([k,i])=>typeof vocab[k]?.[i]==='string'))return false;
  if(kind==='catboost')return trees.every(([splits,values])=>splits.length<=16&&
    splits.every(split)&&values.length===n*2**splits.length&&values.every(Number.isFinite));
  return ['lightgbm','xgboost'].includes(kind)&&trees.length%n===0&&trees.every(binary);
}
// One group at a time is set to its fit-period reference. These are local
// sensitivities in log-odds units. Interactions mean they need not add up.
export function sensitivities(m,row,logits,best,runner,scorer){
  const {columns,flags}=m.features;
  const reference=m.features.reference;
  const groups=new Map();
  [...columns,...flags.map(([key])=>key)].forEach((key,i)=>{
    const group=key.endsWith('_name')?'service_area':key;
    if(!groups.has(group))groups.set(group,[]);
    groups.get(group).push(i);
  });
  const changes=[];
  for(const [feature,indices] of groups){
    if(indices.every(i=>row[i]===reference[i]))continue;
    const variant=row.slice();
    for(const i of indices)variant[i]=reference[i];
    const other=scorer(variant);
    const delta=((logits[best]-logits[runner])-(other[best]-other[runner]));
    if(Math.abs(delta)>1e-10)changes.push({feature,log_odds_delta:delta});
  }
  return changes.sort((a,b)=>Math.abs(b.log_odds_delta)-Math.abs(a.log_odds_delta)).slice(0,4);
}
