import {groups,roles} from './roles.mjs';
import {mountGrid} from './grid.mjs';
// ICONS: box arrow-right arrow-up-right arrow-left scan-text shield-alert network timer hand rotate-ccw minus plus user-round lock-keyhole eye eye-off chevron-down chevron-right pause play
const icon=name=>`<svg aria-hidden="true" class="symbol" viewBox="0 0 24 24"><use href="/icons.svg#${name}"/></svg>`;
const login=location.pathname==='/login',explore=location.pathname==='/grid';
const mode=login?'signin':explore?'explorer':'home';
document.body.className=mode;
document.title=(login?'Employee login':explore?'Grid explorer':'PseudoDev · Synthetic demo')+' · Omnify';
const button=(name,label)=>`<button type="button" data-grid="${name}" title="${label}" aria-label="${label}">${icon(name)}</button>`;
const details=[
  ['scan-text','Complaint classification','Identify the likely issue and subtype from registration details.','Officers can compare the suggested category with the intake record and correct it during review.'],
  ['network','Office routing','Find the office best placed to review each complaint.','Officers review the proposed destination before approving a route. Decisions stay in the prototype.'],
  ['shield-alert','Emergency alerts','Bring reported hazards and high-risk cases to an officer’s attention.','The urgent queue puts reported hazards first. Officers can inspect related reports for signs of a wider outage.']
];
const brand=`<a class="brand" href="/" aria-label="Omnify home"><img src="/mark.svg" alt="" width="39" height="39">Omni<span>fy</span></a>`;
const scene=`<div class="scene">
  <canvas id="landscape" aria-hidden="true"></canvas>
  <canvas id="energy" ${explore?'tabindex="0"':''} role="img" aria-label="Illustrative three-dimensional transmission towers and power lines over a terrain grid"></canvas>
</div>`;
const home=`<section class="intro">
  <div class="eyebrow"><i></i> PseudoDev · Synthetic demo</div>
  <h1>Grid intelligence<br>for <em>Odisha.</em></h1>
  <p>Explore 100 fictional complaints across 14 officer dashboards. Check a safety alert or follow a repair from intake to closure.</p>
  <div class="actions"><a class="primary" href="/login">Employee login ${icon('arrow-right')}</a>
    <a class="text" href="/grid">${icon('box')} Explore 3D grid</a></div>
</section>`;
const form=`<section class="form-wrap">
  <a class="back" href="/">${icon('arrow-left')} Back to home</a>
  <form id="login" method="post">
    <div class="eyebrow"><i></i> PseudoDev · Demo only</div>
    <h1>Employee login</h1>
    <p>Demo ID <b>TPCODL-10427</b> · Password <b>123</b><br>Shared demo. Use fictional information only.</p>
    <label for="employee">Employee ID</label>
    <div class="input">${icon('user-round')}<input type="text" autocomplete="off" maxlength="80" name="employeeId" id="employee" required placeholder="Enter employee ID" autocapitalize="characters" spellcheck="false"></div>
    <label for="password">Password</label>
    <div class="input">${icon('lock-keyhole')}<input type="password" autocomplete="off" maxlength="256" name="password" id="password" required placeholder="Enter password">
    <button id="reveal" type="button" aria-label="Show password">${icon('eye')}</button></div>
    <div id="role-block">
      <label for="role">Officer role</label>
      <div class="input">${icon('network')}<select name="role" id="role">
        ${groups.map(([name,items])=>`<optgroup label="${name}">${items.map(id=>`<option value="${id}">${roles[id][0]}</option>`).join('')}</optgroup>`).join('')}
      </select></div>
      <small id="post-hint"></small>
    </div>
    <div id="error" role="alert" hidden></div>
    <button type="submit" class="primary">Log in ${icon('arrow-right')}</button>
  </form>
</section>`;
const viewer=`<section class="grid-intro"><a class="back" href="/">${icon('arrow-left')} Back to home</a>
<h1>Grid explorer</h1><p>Illustrative transmission network</p></section>
<div class="tools"><span>${icon('hand')} Drag to rotate</span>
${button('minus','Zoom out')}${button('plus','Zoom in')}${button('rotate-ccw','Reset view')}
</div>`;
document.querySelector('#portal').innerHTML=`<main>
  ${scene}
  <header>${brand}
  ${login?'<span class="tag">100 synthetic complaints</span>':`
    <nav><a href="/" ${explore?'':'aria-current="page"'}>Overview</a>
    <a href="/#capabilities">Capabilities</a>
    <a href="/grid" ${explore?'aria-current="page"':''}>3D grid</a></nav>
    <a class="entry" href="/login">Log in ${icon('arrow-up-right')}</a>`}
  </header>
  <div class="hero">${login?form:explore?viewer:home}
    <button id="motion" type="button" aria-label="Pause animation" title="Pause animation">${icon('pause')}</button>
  </div>
  ${mode==='home'?`<section id="capabilities" aria-label="Capabilities">${details.map(([name,title,body,more])=>
    `<article>${icon(name)}<div><h2>${title}</h2><p>${body}</p><p class="more">${more}</p></div></article>`).join('')}</section>`:''}
</main>`;
if(mode==='home'){
  const caps=document.getElementById('capabilities');
  function updateSection(){
    const expanded=location.hash==='#capabilities';
    for(const link of document.querySelectorAll('nav a')){
      if(link.pathname==='/'&&Boolean(link.hash)===expanded)link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
    if(expanded)caps.scrollIntoView({block:'end'});
  }
  window.addEventListener('hashchange',updateSection);
  updateSection();
}
if(login){
  const f=document.querySelector('form'),password=f.elements.password;
  const role=f.elements.role,params=new URLSearchParams(location.search);
  if(Object.hasOwn(roles,params.get('role')))role.value=params.get('role');
  const hint=()=>document.querySelector('#post-hint').textContent=roles[role.value][1]?
    'Demo · Choose your service area in the workspace.':'Demo · DISCOM-wide access for this role.';
  role.onchange=hint;hint();
  const toggle=document.querySelector('#reveal'),error=document.querySelector('#error');
  toggle.onclick=()=>{
    const show=password.type==='password';
    password.type=show?'text':'password';
    toggle.innerHTML=icon(show?'eye-off':'eye');
    toggle.setAttribute('aria-label',show?'Hide password':'Show password');
  };
  f.addEventListener('input',()=>{error.hidden=true});
  f.onsubmit=async event=>{
    event.preventDefault();
    const submit=f.querySelector('[type=submit]');
    if(submit.disabled)return;
    submit.disabled=true;error.hidden=true;
    try{
      const slot=crypto.randomUUID().replaceAll('-','').slice(0,24);
      const response=await fetch('/api/v1/session',{method:'POST',headers:{'X-GS-Tab':slot,'X-Omnify':'console','Content-Type':'application/json'},
        body:JSON.stringify({employeeId:f.elements.employeeId.value.trim(),password:password.value,role:role.value,area:params.has('area')?Number(params.get('area')):undefined})});
      if(!response.ok)throw Error((await response.json()).error);
      sessionStorage.setItem('gs-slot',slot);
      f.reset();location.replace('/console');
    }catch(err){
      error.textContent=err.message==='Failed to fetch'?'Could not reach Omnify. Check your connection and retry.':err.message;
      error.hidden=false;password.select();submit.disabled=false;
    }
  };
}
mountGrid({explore,icon});
