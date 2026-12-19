// Prototype postings. The server binds a posting and its area to each authenticated session.
export const fields=['circle_name','division_name','sub_division_name','section_name'];
export const levels=['DISCOM','Circle','Division','Subdivision','Section'];
export const roles={
  care: ['Customer Care Executive',0,'Consumer desk','Register complaints, verify predictions and route cases to the right desk.','source','Intake channels'],
  je: ['Section Manager / JE',4,'Section operations','Check local reports, assign field work and verify completed repairs.','kind','Section workload'],
  line: ['Lineman',4,'My field jobs','Acknowledge assigned jobs, report progress and submit work for verification.','stage','Field progress'],
  billing: ['Billing Officer',2,'Billing investigations','Check disputed charges and readings. Request meter checks or submit findings.','kind','Billing workload'],
  meter: ['Meter Officer',2,'Meter inspections','Track meter jobs, record findings and refer adjustments to billing.','section_name','Inspections by section'],
  safety: ['Safety Officer',0,'Safety response','Acknowledge alerts, record safety checks and flag unresolved risks.','circle_name','Alerts by circle'],
  regulatory: ['Regulatory Officer',0,'Compliance desk','Check deadline risks, record compliance findings and follow escalations.','riskGroup','Deadline coverage'],
  sdo: ['Sub-Divisional Officer',3,'Subdivision desk','Coordinate sections, review delays and respond to escalations.','section_name','Section comparison'],
  division: ['Divisional Manager',2,'Division desk','Coordinate technical and commercial teams across the division.','sub_division_name','Subdivision comparison'],
  circle: ['Circle Head',1,'Circle performance','Compare divisions, intervene on delayed cases and issue directions.','division_name','Division comparison'],
  operations: ['Chief Operations',0,'Network operations','Oversee supply restoration, field assignments and unresolved incidents.','circle_name','Network workload by circle'],
  commercial: ['Chief Commercial',0,'Commercial services','Monitor billing investigations, meter work and commercial escalations.','circle_name','Commercial work by circle'],
  ceo: ['CEO',0,'Executive overview','Monitor service delivery across the DISCOM and act on executive escalations.','circle_name','Circle comparison']
};
// Commercial subdivisions have a separate line of supervision.
roles.sales=['SDO – Commercial',3,'Commercial subdivision','Oversee local billing and metering work and resolve commercial escalations.','section_name','Commercial cases by section'];
export const roleName=id=>roles[id]?.[0]??id;
export const stages={open:'Open',assigned:'Assigned',working:'In progress',resolved:'Awaiting verification',closed:'Closed'};
export const groups=[
  ['Consumer service',['care']],
  ['Field operations',['je','line']],
  ['Commercial services',['billing','meter']],
  ['Territorial supervision',['sdo','sales','division','circle']],
  ['Company leadership',['operations','commercial','ceo']],
  ['Safety & compliance',['safety','regulatory']]
];
export const areaName=path=>path.length?[...path].reverse().join(' · '):'All service areas';
export function optionsFor(paths,level){
  const seen=new Map();
  for(const [i,path] of paths.entries()){
    const name=areaName(path.slice(0,level));
    if(!seen.has(name))seen.set(name,i);
  }
  return [...seen].sort(([a],[b])=>a.localeCompare(b));
}

// Desk tabs bind to a workflow filter, a management report, or a specialist tool.
// A page ID is unique within a posting. Only front-line postings start with a list.
export const executive=role=>['ceo','operations','commercial','circle'].includes(role);
export const supervisory=role=>executive(role)||['division','sdo','sales'].includes(role);
const inbox=['incoming','Escalations','triangle-alert'];
const signals=['signals','Outage signals','network'];
const safety=['waiting','Safety checks','shield-check'];
const verification=['resolved','Verification','list-checks'];
const progress=['working','In progress','activity'];
const history=['closed','Closed work','circle-check'];
const risk=['risk','SLA at risk','timer'];
const reports=['exposure','Service risks','radar'];
export const desks={
  care:{
    home:'Intake & routing',first:'pending',list:'Awaiting review',cards:['pending','urgent','updated','closed'],
    tabs:[['queue','Review queue','clipboard-check'],['emergency','Emergency triage','siren'],['all','Track complaints','search'],['closed','Reopen cases','files']]
  },
  je:{
    home:'Section dispatch',first:'dispatch',list:'Ready for assignment',cards:['dispatch','field','verifyField','waiting'],
    tabs:[['field','Field assignments','zap'],['verifyField','Verify repairs','list-checks'],safety,inbox,['active','Section register','files'],signals]
  },
  line:{
    home:'My field jobs',first:'todo',list:'Jobs to start',cards:['todo','working','resolved','closed'],
    tabs:[progress,['resolved','Submitted jobs','clipboard-check'],history]
  },
  billing:{
    home:'Billing desk',first:'todo',list:'Investigations to start',cards:['todo','working','resolved','risk'],
    tabs:[['working','Investigations','file-text'],['resolved','Findings sent','clipboard-check'],risk,['all','Billing history','files']]
  },
  meter:{
    home:'Inspection desk',first:'todo',list:'Inspections to start',cards:['todo','working','resolved','escalated'],
    tabs:[['working','Inspections','monitor-dot'],['resolved','Reports sent','clipboard-check'],['escalated','Escalated jobs','triangle-alert'],['all','Meter history','files']]
  },
  safety:{
    home:'Alert response',first:'unseen',list:'Awaiting acknowledgement',cards:['unseen','checking','checked','escalated'],
    tabs:[['checking','Checks in progress','shield-check'],['checked','Checks recorded','check-check'],['escalated','Escalated alerts','triangle-alert'],['all','Alert register','siren']]
  },
  regulatory:{
    home:'Compliance desk',first:'risk',list:'Provisional SLA risks',cards:['risk','unclear','timed','audited'],
    tabs:[['unclear','Missing deadlines','clock-3'],['timed','Follow-up timers','timer'],['audited','Audit findings','file-text'],['escalated','Escalations','triangle-alert'],['analytics','Model validation','chart-no-axes-combined']]
  },
  sdo:{
    home:'Section performance',cards:['active','field','resolved','incoming'],
    tabs:[['dispatch','Dispatch backlog','inbox'],['field','Field coordination','zap'],verification,inbox,signals]
  },
  sales:{
    home:'Commercial review',cards:['billing','meter','resolved','incoming'],
    tabs:[['billing','Billing follow-up','file-text'],['meter','Meter follow-up','monitor-dot'],verification,risk,inbox]
  },
  division:{
    home:'Division overview',cards:['technical','business','resolved','incoming'],
    tabs:[['regions','Subdivisions','layers'],['technical','Technical work','zap'],['business','Commercial work','file-text'],verification,risk,inbox]
  },
  circle:{
    home:'Circle overview',cards:['active','closed','risk','incoming'],
    tabs:[['regions','Divisions','layers'],reports,['risk','Interventions','timer'],inbox]
  },
  operations:{
    home:'Network overview',cards:['active','field','waiting','incoming'],
    tabs:[['regions','Circle workload','layers'],['capacity','Field coverage','route'],safety,signals,inbox]
  },
  commercial:{
    home:'Commercial overview',cards:['billing','meter','risk','incoming'],
    tabs:[['capacity','Desk comparison','layers'],['regions','Circle results','map-pin'],['risk','Deadline risks','timer'],inbox]
  },
  ceo:{
    home:'Executive overview',cards:['active','closure','risk','incoming'],
    tabs:[['regions','Circle performance','map-pin'],['capacity','Service lines','layers'],reports,['incoming','Decisions due','triangle-alert']]
  }
};
export const menuFor=role=>[['desk',desks[role].home,'layout-dashboard'],...desks[role].tabs];
export const isReport=(role,page)=>supervisory(role)&&['desk','regions','capacity','exposure'].includes(page);
