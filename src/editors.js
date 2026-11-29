/* ASA Robotics prototype editors. No network dependencies.
 * Contract: createCircuit/createProgram return setState, dispose and optional zoom/fit.
 * State is supplied by the shared application. Changes are emitted as partial patches.
 * Circuit connections are a deliberately bounded demo, not an analogue circuit solver.
 */
(() => {
  'use strict';
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const clamp = (value, min, max) => Math.min(max, Math.max(min, Number(value) || 0));
  let sequence = 0;
  const slotByPart = {board:'controller',driver:'driver',battery:'battery','motor-left':'motorLeft','motor-right':'motorRight',sensor:'sensor','line-sensor':'lineSensor'};
  function installed(state,slot) { return state.robot?.parts ? Boolean(state.robot.parts[slot]) : slot === 'lineSensor' ? false : slot === 'sensor' ? state.robot?.sensor !== false : true; }
  function spec(state,slot) { return state.robot?.specs?.[slot] || null; }
  const voltageLabel = value => Number.isFinite(Number(value)) ? Number(value).toLocaleString('ru-RU')+' В' : '—';
  const defaults = {mode:'blocks', speed:60, threshold:20, turn:90, avoid:true, pattern:'avoid', cppCustom:null};
  function distanceSensor(robot = {}) {
    const part = robot.specs?.sensor || {}, single = part.protocol === 'single-signal' || Number(part.pins) === 3 || robot.parts?.sensor === 'sensor-ping3';
    return {single, name:single?'PING)))':'HC-SR04', label:part.label || (single?'Дальномер PING · 3 контакта':'Дальномер HC-SR04 · 4 контакта')};
  }
  function lineSensors(robot = {}) {
    const part=robot.specs?.lineSensor||{},count=Math.round(clamp(robot.lineSensorCount??3,1,3));
    const digital=part.interface==='digital'||part.output==='DO'||robot.parts?.lineSensor==='lineSensor-tcrt5000';
    return {count,digital,pins:Array.from({length:count},(_,i)=>'A'+i),name:digital?'KY-033':'Аналоговый датчик',label:part.label||'Датчик линии',activeLevel:part.activeLevel==='LOW'?'LOW':'HIGH'};
  }

  function createCircuit(container, options) {
    const instance = ++sequence;
    let state = options.state;
    const mini = Boolean(options.mini);
    let scale = 1, offsetX = 0, offsetY = 0, pan = null, componentSignature = '';
    const emit = (patch) => options.onChange?.({circuit:patch});
    const part = (id, label, body) => `<g class="circuit-part" data-part="${id}" role="button" tabindex="0" aria-label="${label}">${body}</g>`;
    const wire = (path, color, circuit, extra = '') => `<g class="circuit-wire-group" data-circuit="${circuit}"><path class="circuit-wire-shadow" d="${path}"/><path class="circuit-wire" d="${path}" stroke="${color}" ${extra}/><path class="circuit-wire-hit" d="${path}" data-toggle="${circuit}"/></g>`;
    const headers = Array.from({length:12}, (_, i) => `<rect x="${352+i*16}" y="252" width="11" height="12" rx="1" fill="#657883"/><circle cx="${357+i*16}" cy="258" r="2.4" fill="#526570"/>`).join('');
    const lowerHeaders = Array.from({length:10}, (_, i) => `<rect x="${388+i*16}" y="385" width="11" height="12" rx="1" fill="#6a7c84"/><circle cx="${393+i*16}" cy="391" r="2.4" fill="#5d6970"/>`).join('');
    const motor = (id, x, y, label) => part(id, label, `<rect class="circuit-selection" x="${x-12}" y="${y-14}" width="143" height="106" rx="16"/><g filter="url(#cs${instance})"><rect x="${x+12}" y="${y+8}" width="91" height="58" rx="9" fill="#f7c842"/><rect x="${x+3}" y="${y+16}" width="39" height="42" rx="5" fill="#d5dce3"/><rect x="${x}" y="${y+21}" width="12" height="32" rx="3" fill="#4d5966"/><rect x="${x+95}" y="${y+31}" width="24" height="10" rx="2" fill="#d6dde2"/><circle cx="${x+73}" cy="${y+37}" r="15" fill="#efbd2f"/><circle cx="${x+73}" cy="${y+37}" r="5" fill="#6e6d5a"/><circle cx="${x+50}" cy="${y+17}" r="3" fill="#cb9d1e"/><circle cx="${x+50}" cy="${y+57}" r="3" fill="#cb9d1e"/></g><path class="circuit-motor-spin" data-motor="${id}" d="M${x+92} ${y-6}a16 16 0 0 1 13 14m-4-2 4 2 1-5" fill="none" stroke="#23b5a2" stroke-width="3" stroke-linecap="round"/><text class="circuit-meta" x="${x+59}" y="${y+86}" text-anchor="middle">${label}</text>`);
    function batteryBody() {
      const b = spec(state,'battery'), kind = b?.batteryType || '18650', count = b?.count || 2;
      let artwork = '<rect x="139" y="526" width="172" height="75" rx="9" fill="#788391"/>';
      if(kind==='9v') {
        artwork='<rect x="187" y="524" width="78" height="79" rx="7" fill="#c8a44a"/><path d="M187 550h78v53h-78Z" fill="#273b55"/><rect x="199" y="516" width="17" height="10" rx="4" fill="#b9c4d0"/><rect x="238" y="516" width="16" height="10" rx="3" fill="#b9c4d0"/><text x="226" y="570" fill="#f1f5fa" font-size="18" font-weight="700" text-anchor="middle">9V</text><text x="226" y="591" fill="#b6c5d4" font-size="11" text-anchor="middle">PP3</text><path d="M265 552h45m-45 28h45" stroke="#526579" stroke-width="3"/>';
      } else {
        const columns=kind==='aa'?Math.ceil(count/2):1, cellW=(146-(columns-1)*5)/columns;
        for(let i=0;i<count;i++) {
          const col=kind==='aa'?Math.floor(i/2):0,row=i%2,x=152+col*(cellW+5),y=537+row*31;
          artwork+=`<rect x="${x}" y="${y}" width="${cellW}" height="23" rx="9" fill="${kind==='aa'?'#aaaeb4':'#687887'}"/><rect x="${x+7}" y="${y}" width="8" height="23" fill="#dce0e5"/><text x="${x+cellW/2+3}" y="${y+16}" fill="${kind==='aa'?'#3c4958':'#edf3fa'}" font-size="${columns>2?8:10}" text-anchor="middle">${kind==='aa'?'AA':'18650'}</text>`;
        }
      }
      return `<rect class="circuit-selection" x="126" y="503" width="199" height="118" rx="15"/><g filter="url(#cs${instance})">${artwork}</g><text x="225" y="633" class="circuit-meta" text-anchor="middle">${escape(b?.label||'Питание')} · ${voltageLabel(b?.voltage??7.4)}</text>`;
    }
    function driverBody() {
      const d=spec(state,'driver'), compact=d?.id==='driver-tb6612', name=compact?'TB6612FNG':'L298N';
      const pins=compact?['PWMA','PWMB','AIN1','AIN2','BIN1','BIN2','VM','GND','VCC']:['ENA','ENB','IN1','IN2','IN3','IN4','VIN','GND','5V'];
      const pinY=[343,363,383,403,418,433,448,468,483];
      const board=compact
        ? `<rect x="650" y="330" width="160" height="153" rx="6" fill="#b95558"/><rect x="690" y="376" width="80" height="55" rx="3" fill="#71808c"/>${Array.from({length:8},(_,i)=>`<path d="M680 ${381+i*6}h10m80 0h10" stroke="#c3ced8" stroke-width="3"/>`).join('')}<rect x="650" y="341" width="16" height="131" rx="2" fill="#6b7986"/><rect x="794" y="341" width="16" height="131" rx="2" fill="#6b7986"/><text x="731" y="356" fill="#fff4ef" font-size="13" font-weight="700" text-anchor="middle">${name}</text><text x="731" y="454" fill="#fff4ef" font-size="11" text-anchor="middle">STBY = 5V</text>`
        : `<rect x="650" y="330" width="160" height="153" rx="6" fill="#d65c58"/><rect x="684" y="326" width="94" height="56" rx="3" fill="#717e8a"/>${Array.from({length:7},(_,i)=>`<rect x="${687+i*13}" y="318" width="6" height="63" rx="1" fill="#5e6b78"/>`).join('')}<rect x="684" y="404" width="66" height="45" rx="3" fill="#7b8590"/><circle cx="771" cy="419" r="13" fill="#d6dfe4"/><circle cx="772" cy="453" r="9" fill="#d6dfe4"/><rect x="796" y="342" width="20" height="47" rx="3" fill="#2e89be"/><rect x="796" y="408" width="20" height="49" rx="3" fill="#2e89be"/><rect x="644" y="435" width="18" height="49" rx="3" fill="#2e89be"/><text x="731" y="395" fill="#fff4ef" font-size="15" font-weight="700" text-anchor="middle">${name}</text>`;
      return `<rect class="circuit-selection" x="637" y="305" width="187" height="197" rx="16"/><g filter="url(#cs${instance})">${board}</g><text x="729" y="516" class="circuit-meta" text-anchor="middle">${name} · два канала</text><text x="729" y="534" class="circuit-jumper-note" text-anchor="middle">${compact?'STBY подключён к 5V':'PWM: ENA / ENB'}</text>${pins.map((pin,i)=>`<text x="${i>5?665:670}" y="${pinY[i]}" class="circuit-pin circuit-pin-light">${pin}</text>`).join('')}`;
    }
    const lineXs=()=>{const {count}=lineSensors(state.robot);return Array.from({length:count},(_,i)=>156+(i-(count-1)/2)*44);};
    function distanceBody() {
      const sensor=distanceSensor(state.robot),pins=sensor.single?[[115,'GND'],[151,'5V'],[190,'SIG']]:[[115,'VCC'],[140,'TRIG'],[165,'ECHO'],[190,'GND']];
      const capsules=[125,178].map(x=>`<circle cx="${x}" cy="207" r="23" fill="url(#cm${instance})" stroke="#647987" stroke-width=".8"/><circle cx="${x}" cy="207" r="15" fill="#9caab2" stroke="#eef3f6" stroke-width="1.3"/>${Array.from({length:7},(_,row)=>Array.from({length:7},(_,col)=>{const dx=(col-3)*3.5,dy=(row-3)*3.5;return dx*dx+dy*dy<175?`<circle cx="${x+dx}" cy="${207+dy}" r=".9" fill="#536774"/>`:'';}).join('')).join('')}`).join('');
      return `<rect class="circuit-selection" x="88" y="164" width="127" height="99" rx="14"/><g filter="url(#cs${instance})"><rect x="99" y="176" width="107" height="65" rx="3" fill="${sensor.single?'#439275':'#368abb'}" stroke="#326477" stroke-width="1"/><path d="M102 181h99v55H102Z" fill="none" stroke="#a8d5dd" stroke-width=".6"/>${capsules}<circle cx="104" cy="181" r="3" fill="#f0f3f5" stroke="#a9b8c1"/><circle cx="201" cy="236" r="3" fill="#f0f3f5" stroke="#a9b8c1"/><text x="151" y="185" font-size="7.5" fill="#ffffff" font-weight="600" text-anchor="middle">${sensor.name}</text>${pins.map(([x,name])=>`<path d="M${x} 241v10" stroke="#cbb477" stroke-width="4"/><text x="${x}" y="237" text-anchor="middle" class="circuit-pin circuit-pin-light">${name}</text>`).join('')}</g><text x="151" y="283" text-anchor="middle" class="circuit-meta">${sensor.name} · ${pins.length} контакта</text>`;
    }
    function distanceWires() {
      const single=distanceSensor(state.robot).single;
      return wire(`M405 405V480H224V249H${single?151:115}`,'#e34e59','sensorConnected')+wire(`M${single?115:190} 249V498H575V580`,'#334357','sensorConnected')+wire(`M${single?190:140} 249V146H473V245`,'#37a8c4','sensorConnected')+(single?'':wire('M165 249V121H495V245','#6366ef','sensorConnected'));
    }
    function lineSensorBody() {
      const line=lineSensors(state.robot);
      return `<rect class="circuit-selection" x="77" y="326" width="159" height="104" rx="13"/>${lineXs().map((x,i)=>`<g data-line-module="${i}"><rect x="${x-17}" y="339" width="34" height="52" rx="3" fill="#3982a0" stroke="#386173" stroke-width=".8"/><rect x="${x-9}" y="355" width="18" height="10" rx="1" fill="#6c7784" stroke="#425263" stroke-width=".6"/><path d="M${x-12} 357h3m-3 3h3m-3 3h3m18-6h3m-3 3h3m-3 3h3" stroke="#d8e1e5" stroke-width="1.2"/><rect x="${x-11}" y="370" width="22" height="15" rx="3" fill="#76818c" stroke="#455365" stroke-width=".8"/><circle cx="${x-4}" cy="377" r="4" fill="#bd9dbc" stroke="#e1d3e2" stroke-width=".5"/><circle cx="${x+5}" cy="377" r="4" fill="#7e9bb5" stroke="#cad9e5" stroke-width=".5"/><circle cx="${x+11}" cy="360" r="2.5" fill="#8da4b0" data-line-signal="${i}"/><text x="${x}" y="351" fill="#ffffff" font-size="6.5" text-anchor="middle">${line.digital?'KY-033':'AO'}</text><text x="${x}" y="404" class="circuit-pin" text-anchor="middle">${line.digital?'DO':'AO'} → A${i}</text></g>`).join('')}<text x="156" y="422" class="circuit-meta" text-anchor="middle">Датчик линии · ${line.count} шт.</text>`;
    }
    function lineWires() {
      const xs=lineXs(),colors=['#658fbd','#9c76c8','#2bad8c'];
      return xs.map((x,i)=>wire(`M${x} 391V${455+i*10}H${454+i*18}V405`,colors[i],'lineSensorConnected')).join('')+wire('M69 310V484H405V405','#e34e59','lineSensorConnected')+wire('M244 321V507H575V580','#334357','lineSensorConnected')+xs.map(x=>wire(`M${x+10} 339V310H69`,'#e34e59','lineSensorConnected')+wire(`M${x-10} 339V321H244`,'#334357','lineSensorConnected')).join('');
    }
    const linePinLabels=()=>lineSensors(state.robot).pins.map((pin,i)=>`<text x="${450+i*18}" y="422" class="circuit-pin">${pin}</text>`).join('');
    const distancePinLabels=()=>`<text x="472" y="237" class="circuit-pin">D9</text>${distanceSensor(state.robot).single?'':'<text x="494" y="237" class="circuit-pin">D10</text>'}`;
    function connectionNote() {
      const range=distanceSensor(state.robot),line=lineSensors(state.robot);
      return `Перед физической сборкой проверьте питание и допустимые напряжения выбранных модулей и моторов. Общая земля соединяет модули. PWM: D5/D6, направление: D4/D7/D8/D12. ${range.name}: ${range.single?'SIG D9; один контакт на запуск и приём':'TRIG D9, ECHO D10'}. Датчик линии: ${line.count} шт., ${line.pins.join('/')}, ${line.digital?'цифровые входы DO':'аналоговые входы AO'}, питание 5 В. Расположение выводов на рисунке условное; сверяйтесь с документацией выбранной платы.`;
    }
    const placeholderBounds={board:[304,230,282,211],driver:[637,305,187,232],battery:[126,503,199,136],'motor-left':[838,171,143,112],'motor-right':[838,507,143,112],sensor:[88,164,127,123],'line-sensor':[77,326,159,106]};
    function attachMissingPlaceholders() {
      container.querySelectorAll('[data-part]').forEach(node=>{
        if(node.querySelector('.circuit-missing-placeholder'))return;
        const [x,y,w,h]=placeholderBounds[node.dataset.part]||[0,0,100,100];
        node.insertAdjacentHTML('beforeend',`<g class="circuit-missing-placeholder" aria-hidden="${installed(state,slotByPart[node.dataset.part])}"><rect x="${x}" y="${y}" width="${w}" height="${h-14}" rx="12" fill="#f5f7fb" stroke="#cad3e1" stroke-width="2" stroke-dasharray="7 6"/><text x="${x+w/2}" y="${y+h/2-10}" text-anchor="middle" class="circuit-missing-text">Не установлено</text><text x="${x+w/2}" y="${y+h/2+12}" text-anchor="middle" class="circuit-missing-kind">${escape({board:'Контроллер',driver:'Драйвер',battery:'Питание','motor-left':'Левый мотор','motor-right':'Правый мотор',sensor:'Дальномер','line-sensor':'Датчик линии'}[node.dataset.part])}</text></g>`);
      });
    }
    container.classList.add('circuit-view');
    if (mini) container.classList.add('circuit-view--mini');
    container.innerHTML = `<svg class="circuit-svg" viewBox="0 60 1040 610" aria-label="Электрическая схема робота Arduino с драйвером и двумя моторами">
      <defs><pattern id="cg${instance}" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="0.8" fill="#c9d3e1"/></pattern><filter id="cs${instance}" x="-30%" y="-30%" width="160%" height="170%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#293b52" flood-opacity=".13"/></filter><radialGradient id="cm${instance}"><stop stop-color="#576773"/><stop offset=".55" stop-color="#3d505e"/><stop offset=".65" stop-color="#c7d4dc"/><stop offset=".82" stop-color="#eff4f6"/><stop offset="1" stop-color="#8f9fa8"/></radialGradient></defs>
      <rect width="1040" height="800" fill="url(#cg${instance})"/>
      <g class="circuit-scene">
      ${wire('M310 552H599V442H650', '#e34e59', 'powered')}
      ${wire('M310 580H575V464H650', '#334357', 'powered')}
      ${wire('M350 405V518H599', '#e34e59', 'powered')}
      ${wire('M370 405V580H575', '#334357', 'powered')}
      <g class="circuit-distance-wires">${distanceWires()}</g>
      ${wire('M570 280H615V340H650', '#4b73e4', 'powered')}
      ${wire('M570 300H605V360H650', '#20a76e', 'powered')}
      ${wire('M570 320H595V380H650', '#c39233', 'powered')}
      ${wire('M570 340H585V400H650', '#7e63bb', 'powered')}
      ${wire('M570 360H590V415H650', '#5a7a96', 'powered')}
      ${wire('M570 380H600V430H650', '#cd7d4e', 'powered')}
      ${wire('M405 405V480H625V480H650', '#e34e59', 'powered')}
      ${wire('M810 356H838V216H850', '#e34e59', 'motorLeft')}
      ${wire('M810 379H826V242H850', '#334357', 'motorLeft')}
      ${wire('M810 422H835V552H850', '#e34e59', 'motorRight')}
      ${wire('M810 446H821V574H850', '#334357', 'motorRight')}
      <g class="circuit-line-wires">${lineWires()}</g>
      ${part('board', 'Arduino Uno', `<rect class="circuit-selection" x="316" y="231" width="268" height="188" rx="18"/><g filter="url(#cs${instance})"><path d="M340 245H558L570 257V396L560 405H340Q329 405 329 394V257Q329 245 340 245" fill="#168895"/><path d="M346 272H552M344 375H554" stroke="#63b4ba" stroke-width="1" opacity=".6"/><rect x="307" y="278" width="51" height="44" rx="4" fill="#dce3e8"/><rect x="307" y="286" width="14" height="28" fill="#b5c0c8"/><rect x="322" y="349" width="40" height="34" rx="6" fill="#76828f"/><circle cx="333" cy="367" r="9" fill="#586775"/><rect x="412" y="338" width="116" height="26" rx="2" fill="#687e88"/><rect x="430" y="289" width="34" height="33" rx="2" fill="#6b7b89"/><text x="494" y="321" fill="#e9fbfc" font-size="18" font-weight="700" text-anchor="middle">UNO</text><path d="M382 300c-15-19-31 18-13 17 15 1 16-24 31-17 15 10-4 30-13 11" fill="none" stroke="#e4f8f8" stroke-width="3"/><circle cx="371" cy="309" r="2" fill="#e4f8f8"/><path d="M390 309h8m-4-4v8" stroke="#e4f8f8" stroke-width="2"/>${headers}${lowerHeaders}<circle cx="342" cy="259" r="4" fill="#d5dde1"/><circle cx="558" cy="393" r="4" fill="#d5dde1"/><circle cx="552" cy="274" r="3" fill="#b3e364"/><text x="450" y="438" class="circuit-meta" text-anchor="middle">Arduino Uno</text></g><text x="348" y="422" class="circuit-pin">VIN</text><text x="369" y="422" class="circuit-pin">GND</text><text x="403" y="422" class="circuit-pin">5V</text><g class="circuit-line-pin-labels">${linePinLabels()}</g><g class="circuit-distance-pin-labels">${distancePinLabels()}</g><text x="546" y="283" class="circuit-pin circuit-pin-light">D5</text><text x="546" y="303" class="circuit-pin circuit-pin-light">D6</text><text x="546" y="323" class="circuit-pin circuit-pin-light">D4</text><text x="546" y="343" class="circuit-pin circuit-pin-light">D7</text><text x="546" y="363" class="circuit-pin circuit-pin-light">D8</text><text x="540" y="383" class="circuit-pin circuit-pin-light">D12</text>`)}
      <g class="circuit-sensor-wrap">${part('sensor', 'Передний дальномер', distanceBody())}</g>
      <g class="circuit-line-sensor-wrap">${part('line-sensor', 'Датчик линии', lineSensorBody())}</g>
      ${part('driver', 'Драйвер моторов', driverBody())}
      ${motor('motor-left',850,185,'Левый мотор')}${motor('motor-right',850,521,'Правый мотор')}
      ${part('battery', 'Питание робота', batteryBody())}
      <g class="circuit-junctions" fill="#e34e59"><circle cx="599" cy="518" r="4"/><circle cx="405" cy="480" r="4"/></g><g fill="#334357"><circle cx="575" cy="580" r="4"/><circle cx="575" cy="498" r="4"/></g>
      </g></svg>
      ${mini ? '' : `<div class="circuit-connection-bar" aria-label="Подключения"><button type="button" data-connection="powered"><i></i>Питание</button><button type="button" data-connection="motorLeft"><i></i>Левый мотор</button><button type="button" data-connection="motorRight"><i></i>Правый мотор</button><button type="button" data-connection="sensorConnected"><i></i>Дальномер</button><button type="button" data-connection="lineSensorConnected"><i></i>Линия</button></div><div class="circuit-tip">Выберите деталь · Нажмите на соединение, чтобы отключить его</div>`}
      <div class="circuit-power-label"><span></span><b>Цепь подключена</b></div>${mini ? '' : `<details class="circuit-info"><summary aria-label="О логической схеме соединений">О схеме</summary><p>Это учебная логическая схема соединений. Она не рассчитывает токи и напряжения.</p><p data-circuit-note>${escape(connectionNote())}</p></details>`}`;
    const svg = container.querySelector('svg');
    const scene = container.querySelector('.circuit-scene');
    attachMissingPlaceholders();
    function transform() { scene.setAttribute('transform', `translate(${offsetX + 520} ${offsetY + 350}) scale(${scale}) translate(-520 -350)`); }
    function select(id) { options.onSelect?.({kind:'part',id}); }
    function toggle(key) {
      if (!(key in {powered:1,motorLeft:1,motorRight:1,sensorConnected:1,lineSensorConnected:1})) return;
      if(!connectionAvailable(key))return;
      const current = state.circuit?.[key] !== false;
      emit({[key]:!current});
    }
    function click(event) {
      if (pan?.moved) return;
      const button = event.target.closest('[data-connection]');
      if (button) { toggle(button.dataset.connection); return; }
      const component = event.target.closest('[data-part]');
      if (component) { select(component.dataset.part); return; }
      const hit = event.target.closest('[data-toggle]');
      if (hit && !mini) toggle(hit.dataset.toggle);
    }
    function keydown(event) {
      const component = event.target.closest('[data-part]');
      if (component && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); select(component.dataset.part); }
    }
    function pointerdown(event) {
      if (event.target.closest('[data-part],[data-toggle]') || event.button !== 0) return;
      pan = {x:event.clientX,y:event.clientY,startX:offsetX,startY:offsetY,moved:false};
      svg.setPointerCapture(event.pointerId);
    }
    function pointermove(event) {
      if (!pan) return;
      const rect = svg.getBoundingClientRect();
      const ratio = 1040 / Math.max(rect.width,1);
      if (Math.abs(event.clientX-pan.x)+Math.abs(event.clientY-pan.y)>4) pan.moved = true;
      offsetX = pan.startX + (event.clientX-pan.x)*ratio;
      offsetY = pan.startY + (event.clientY-pan.y)*ratio;
      transform();
    }
    function pointerup() { setTimeout(() => {pan=null;},0); }
    function wheel(event) { event.preventDefault(); zoom(-event.deltaY/180); }
    function zoom(amount) { scale=clamp(scale*Math.exp(Number(amount)*.18),.5,3.5);transform(); }
    function fit() { scale=1;offsetX=0;offsetY=0;transform(); }
    function connectionAvailable(key) {
      const base=installed(state,'controller')&&installed(state,'driver')&&installed(state,'battery');
      if(!base)return false;
      if(key==='motorLeft'||key==='motorRight')return installed(state,key);
      if(key==='sensorConnected')return installed(state,'sensor');
      if(key==='lineSensorConnected')return installed(state,'lineSensor');
      return true;
    }
    function updateComponentArtwork() {
      const key=JSON.stringify([state.robot?.parts,state.robot?.lineSensorCount,state.robot?.specs?.sensor,state.robot?.specs?.lineSensor,state.robot?.specs?.battery,state.robot?.specs?.driver]);
      if(key===componentSignature)return;
      componentSignature=key;
      container.querySelector('[data-part="battery"]').innerHTML=batteryBody();
      container.querySelector('[data-part="driver"]').innerHTML=driverBody();
      container.querySelector('[data-part="sensor"]').innerHTML=distanceBody();
      container.querySelector('[data-part="line-sensor"]').innerHTML=lineSensorBody();
      container.querySelector('.circuit-distance-wires').innerHTML=distanceWires();
      container.querySelector('.circuit-line-wires').innerHTML=lineWires();
      container.querySelector('.circuit-line-pin-labels').innerHTML=linePinLabels();
      container.querySelector('.circuit-distance-pin-labels').innerHTML=distancePinLabels();
      const note=container.querySelector('[data-circuit-note]');if(note)note.textContent=connectionNote();
      attachMissingPlaceholders();
      for(const [id,slot]of Object.entries(slotByPart)) {
        const node=container.querySelector(`[data-part="${id}"]`);
        const label=spec(state,slot)?.label;
        if(label)node.setAttribute('aria-label',label);
        if(id==='board'&&label){const meta=node.querySelector('.circuit-meta');if(meta)meta.textContent=label;}
        if(id.startsWith('motor')&&label){const meta=node.querySelector('.circuit-meta');if(meta)meta.textContent=(id==='motor-left'?'Л · ':'П · ')+(spec(state,slot)?.motorType==='tt'?'TT':spec(state,slot)?.motorType==='n20'?'Micro Metal':spec(state,slot)?.motorType==='romi'?'Romi':'Micro-servo');}
      }
    }
    function setState(next) {
      state = next;
      updateComponentArtwork();
      const c = state.circuit || {};
      const powered = c.powered !== false && state.robot?.powerSwitchOn !== false && connectionAvailable('powered');
      const active = powered && state.sim?.running;
      container.querySelectorAll('[data-part]').forEach(node => {
        node.classList.toggle('is-selected',state.selected?.kind === 'part' && state.selected.id === node.dataset.part);
        const missing=!installed(state,slotByPart[node.dataset.part]);node.classList.toggle('is-missing',missing);node.setAttribute('aria-disabled',String(missing));
        node.querySelector('.circuit-missing-placeholder')?.setAttribute('aria-hidden',String(!missing));
      });
      container.querySelectorAll('[data-circuit]').forEach(node => {
        const connected = c[node.dataset.circuit] !== false && connectionAvailable(node.dataset.circuit) && (node.dataset.circuit!=='powered'||state.robot?.powerSwitchOn!==false);
        node.classList.toggle('is-disconnected',!connected);
        node.classList.toggle('is-unavailable',!connectionAvailable(node.dataset.circuit));
        node.classList.toggle('is-live',active && connected);
      });
      container.querySelectorAll('[data-connection]').forEach(button => {
        const connected = c[button.dataset.connection] !== false && connectionAvailable(button.dataset.connection);
        button.classList.toggle('is-disconnected',!connected);
        button.disabled=!connectionAvailable(button.dataset.connection);
        button.setAttribute('aria-pressed',String(connected));
        button.title = `${connected?'Отключить':'Подключить'}: ${button.textContent.trim()}`;
      });
      container.querySelectorAll('[data-motor]').forEach(node => {
        const left = node.dataset.motor === 'motor-left';
        node.style.opacity = active && c[left?'motorLeft':'motorRight'] !== false && Math.abs(state.sim?.[left?'left':'right'] || 0)>0.001 ? '1' : '.15';
      });
      container.querySelectorAll('[data-line-signal]').forEach(node=>{
        const high=powered&&c.lineSensorConnected!==false&&connectionAvailable('lineSensorConnected')&&!!state.sim?.lineSignals?.[Number(node.dataset.lineSignal)];
        node.setAttribute('fill',high?'#4ee2a4':'#8da4b0');
      });
      const label = container.querySelector('.circuit-power-label');
      label.classList.toggle('is-disconnected',!powered);
      const complete=connectionAvailable('powered');
      label.querySelector('b').textContent = !complete?'Цепь не собрана':powered ? (state.sim?.running ? 'Цепь работает' : 'Цепь подключена') : 'Питание отключено';
    }
    container.addEventListener('click',click);
    container.addEventListener('keydown',keydown);
    svg.addEventListener('pointerdown',pointerdown);
    svg.addEventListener('pointermove',pointermove);
    svg.addEventListener('pointerup',pointerup);
    svg.addEventListener('pointercancel',pointerup);
    svg.addEventListener('wheel',wheel,{passive:false});
    setState(state);
    return {setState,zoom,fit,dispose(){container.removeEventListener('click',click);container.removeEventListener('keydown',keydown);svg.removeEventListener('pointerdown',pointerdown);svg.removeEventListener('pointermove',pointermove);svg.removeEventListener('pointerup',pointerup);svg.removeEventListener('pointercancel',pointerup);svg.removeEventListener('wheel',wheel);container.innerHTML='';container.classList.remove('circuit-view','circuit-view--mini');}};
  }

  function arduinoCode(p, robot = {}) {
    p={...defaults,...p};
    const pwm = Math.round(clamp(p.speed,0,100)*255/100);
    const duration = Math.round(clamp(p.turn,15,180)/90*520);
    const rL=Number(robot.wheelRadiusLeft||robot.wheelRadius||.034),rR=Number(robot.wheelRadiusRight||robot.wheelRadius||.034);
    const rpmL=Number(robot.motorRPMLeft||robot.motorRPM||180),rpmR=Number(robot.motorRPMRight||robot.motorRPM||180);
    const estimatedSpeed=(rL*rpmL+rR*rpmR)/2*Math.PI*2/60*.55;
    const squareDriveDuration = pwm > 0 ? Math.round(0.7 / (estimatedSpeed * clamp(p.speed,0,100) / 100) * 1000) : 0;
    const compact=robot.parts?.driver==='driver-tb6612',range=distanceSensor(robot),line=lineSensors(robot);
    const components=robot.specs||{};
    const driverNote=compact?'TB6612FNG: PWMA D5, PWMB D6; STBY соединён с 5 В.':'L298N: ENA D5, ENB D6. PWM-перемычки ENA/ENB сняты.';
    const header=`// ASA LAB — ${components.controller?.label||'Arduino Uno R3'}
// Драйвер: ${components.driver?.label||(compact?'TB6612FNG':'L298N')}
// Питание: ${components.battery?.label||'аккумуляторный блок'}; ${voltageLabel(components.battery?.voltage??7.4)} номинально.
// Учебная логическая схема, не готовая инструкция по монтажу.
// Проверьте питание, общую землю и документацию конкретной платы.
// ${driverNote}
// ${range.name}: ${range.single?'SIG D9, 5V, GND':'TRIG D9, ECHO D10, 5V, GND'}.
// Скорость и время поворота требуют калибровки реального робота.
`;
    const rangeDeclaration=range.single?'const byte SIG = 9;':'const byte TRIG = 9, ECHO = 10;';
    const rangeRead=range.single?`  // PING: один SIG сначала запускает измерение, затем принимает импульс.
  pinMode(SIG, OUTPUT);
  digitalWrite(SIG, LOW);
  delayMicroseconds(2);
  digitalWrite(SIG, HIGH);
  delayMicroseconds(5);
  digitalWrite(SIG, LOW);
  pinMode(SIG, INPUT);
  unsigned long duration = pulseIn(SIG, HIGH, 30000);`:`  digitalWrite(TRIG, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG, LOW);
  unsigned long duration = pulseIn(ECHO, HIGH, 30000);`;
    let lineDeclarations='';
    if(p.pattern==='line') {
      lineDeclarations=`
// ${line.label}: ${line.count} шт., слева направо ${line.pins.join('/')}.
const byte LINE_COUNT = ${line.count};
const byte LINE_PINS[] = {${line.pins.join(', ')}};
`;
      if(line.digital) lineDeclarations+=`// KY-033: DO подключены к ${line.pins.join('/')} как к цифровым входам.
// Настройте порог потенциометра. Для модуля с обратной полярностью замените HIGH/LOW.
const byte LINE_ACTIVE = ${line.activeLevel};

int readLine(byte i) {
  return digitalRead(LINE_PINS[i]) == LINE_ACTIVE ? 1000 : 0;
}
`;
      else lineDeclarations+=`// Аналоговый выход: чёрная полоса даёт более высокий уровень.
int lineMin[] = {${Array(line.count).fill(1023).join(', ')}};
int lineMax[] = {${Array(line.count).fill(0).join(', ')}};
bool lineCalibrated = false;

void calibrateLine() {
  // В течение 4 с проведите датчиками над белым фоном и чёрной линией.
  // Моторы во время калибровки остановлены.
  Serial.println("Move sensors across black and white for 4 seconds");
  unsigned long started = millis();
  while (millis() - started < 4000) {
    for (byte i = 0; i < LINE_COUNT; i++) {
      int value = analogRead(LINE_PINS[i]);
      lineMin[i] = min(lineMin[i], value);
      lineMax[i] = max(lineMax[i], value);
    }
    delay(5);
  }
  lineCalibrated = true;
  for (byte i = 0; i < LINE_COUNT; i++) {
    if (lineMax[i] - lineMin[i] < 80) lineCalibrated = false;
  }
}

int readLine(byte i) {
  int range = lineMax[i] - lineMin[i];
  if (range < 80) return 0;
  long value = (long)(analogRead(LINE_PINS[i]) - lineMin[i]) * 1000 / range;
  return constrain(value, 0, 1000);
}
`;
    }
    const lineSetup=p.pattern==='line'?`  for (byte pin : LINE_PINS) pinMode(pin, ${line.digital?'INPUT_PULLUP':'INPUT'});
${line.digital?'':'  calibrateLine();\n'}`:'';
    const beginning=header+`
const byte PWM_LEFT = 5, PWM_RIGHT = 6;
const byte LEFT_IN1 = 4, LEFT_IN2 = 7, RIGHT_IN1 = 8, RIGHT_IN2 = 12;
${rangeDeclaration}
const int SPEED = ${pwm};
const int SAFE_DISTANCE_CM = ${Math.round(p.threshold)};

void motors(int left, int right) {
  digitalWrite(LEFT_IN1, left >= 0);
  digitalWrite(LEFT_IN2, left < 0);
  digitalWrite(RIGHT_IN1, right >= 0);
  digitalWrite(RIGHT_IN2, right < 0);
  analogWrite(PWM_LEFT, constrain(abs(left), 0, 255));
  analogWrite(PWM_RIGHT, constrain(abs(right), 0, 255));
}

float distanceCm() {
${rangeRead}
  return duration == 0 ? -1 : duration / 58.0;
}
`+lineDeclarations+`
void setup() {
  const byte outputs[] = {PWM_LEFT, PWM_RIGHT, LEFT_IN1, LEFT_IN2, RIGHT_IN1, RIGHT_IN2${range.single?'':', TRIG'}};
  for (byte pin : outputs) pinMode(pin, OUTPUT);
  pinMode(${range.single?'SIG':'ECHO'}, INPUT);
  Serial.begin(9600);
  motors(0, 0);
${lineSetup}}

`;
    if(p.pattern==='line') {
      const noCalibration=line.digital?'':'!lineCalibrated || ';
      if(line.count===1) return beginning+`// Один датчик различает фон и полосу, но не определяет сторону потери линии.
// Поставьте его на край полосы; для другого края поменяйте знак correction.
void loop() {
  if (${noCalibration}SPEED == 0) {
    motors(0, 0);
  } else {
    float error = (readLine(0) - 500) / 500.0f;
    int correction = (int)(error * SPEED * 0.42f);
    motors(SPEED + correction, SPEED - correction);
  }
  delay(10);
}
`;
      return beginning+`void loop() {
  int total = 0;
  long weighted = 0;
  for (byte i = 0; i < LINE_COUNT; i++) {
    int value = readLine(i);
    total += value;
    weighted += (long)value * (2 * i - (LINE_COUNT - 1));
  }
  if (${noCalibration}SPEED == 0 || total < 120) {
    motors(0, 0); // Линия потеряна или калибровка не завершена.
  } else {
    float error = (float)weighted / (total * (LINE_COUNT - 1));
    int correction = (int)(error * SPEED * 0.85f);
    motors(SPEED + correction, SPEED - correction);
  }
  delay(10);
}
`;
    }
    if (p.pattern === 'square') {
      if (pwm === 0) return beginning + `void loop() {
  motors(0, 0);
  delay(100);
}
`;
      return beginning + `// Сторона квадрата: 70 см; поворот: 90 градусов.
// Время движения приблизительно по диаметру колёс и номинальным RPM.
// На реальном роботе откалибруйте движение/поворот или примените энкодеры.
const unsigned long DRIVE_TIME_MS = ${squareDriveDuration};

void loop() {
  for (byte side = 0; side < 4; side++) {
    motors(SPEED, SPEED);
    delay(DRIVE_TIME_MS);
    motors(0, 0);
    delay(150);
    motors(SPEED, -SPEED);
    delay(520);
    motors(0, 0);
    delay(150);
  }
}
`;
    }
    if (!p.avoid || p.pattern === 'straight') return beginning + `void loop() {
  motors(SPEED, SPEED);
  Serial.println(distanceCm());
  delay(20);
}
`;
    return beginning + `void loop() {
  float distance = distanceCm();
  Serial.println(distance);
  if (distance > 0 && distance < SAFE_DISTANCE_CM) {
    motors(0, 0);
    delay(150);
    motors(SPEED, -SPEED);
    delay(${duration});
    motors(0, 0);
    delay(100);
  } else {
    motors(SPEED, SPEED);
  }
  delay(20);
}
`;
  }

  function createProgram(container, options) {
    let state=options.state;
    let currentMode=null, signature='', category='motion', zoomLevel=1;
    const update = (patch) => options.onChange?.({program:patch});
    const getProgram = () => ({...defaults,...state.program});
    container.classList.add('program-editor');
    container.innerHTML = `<div class="program-toolbar"><div class="program-mode" role="tablist" aria-label="Язык программы"><button type="button" data-mode="blocks" role="tab">Блоки</button><button type="button" data-mode="cpp" role="tab">C++</button></div><label class="program-template-label"><span>Сценарий</span><select data-template aria-label="Сценарий программы"><option value="avoid">Объезд препятствия</option><option value="straight">Движение прямо</option><option value="square">Квадрат</option><option value="line">Следование по линии</option></select></label></div><div class="program-body"></div><div class="program-footer"><span class="program-execution"><i></i><span>Готово к запуску</span></span><div class="program-zoom"><button type="button" data-zoom="-1" aria-label="Уменьшить программу">−</button><span>100%</span><button type="button" data-zoom="1" aria-label="Увеличить программу">+</button></div></div>`;
    const body=container.querySelector('.program-body');
    const categories=[['motion','Движение','#4378f4'],['sensors','Датчики','#28b985'],['control','Управление','#f2a33e'],['logic','Логика','#9c73df'],['variables','Переменные','#e37baf']];
    function numeric(key,value,min,max,suffix='') {return `<span class="program-number"><input data-value="${key}" aria-label="${{speed:'Скорость в процентах',threshold:'Расстояние в сантиметрах',turn:'Угол поворота'}[key]}" type="number" min="${min}" max="${max}" value="${value}"/><span>${suffix}</span></span>`;}
    function renderBlocks(p) {
      const drive=`<div class="program-block program-block-motion" data-block="drive"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><rect x="4" y="8" width="16" height="10" rx="3"/><circle cx="8" cy="18" r="2"/><circle cx="17" cy="18" r="2"/><path d="M8 8l2-4h5l3 4"/></svg><span>Ехать вперёд</span>${numeric('speed',p.speed,0,100,'%')}</div>`;
      const condition=`<div class="program-condition${p.avoid?'':' is-disabled'}" data-block="condition"><div class="program-condition-head"><span>Если</span><span class="program-sensor-expression">расстояние &lt; ${numeric('threshold',p.threshold,5,150,'см')}</span></div><div class="program-condition-body"><div class="program-block program-block-motion program-block-small"><span class="program-stop-square"></span>Остановить моторы</div><div class="program-block program-block-motion program-block-small"><span class="program-turn-icon">↻</span><span>Повернуть вправо</span>${numeric('turn',p.turn,15,180,'°')}</div></div><div class="program-condition-foot"></div></div>`;
      const square=`${drive}<div class="program-block program-block-control program-block-small">Ехать <span class="program-fixed-number">70 см</span></div><div class="program-block program-block-motion program-block-small"><span class="program-turn-icon">↻</span>Повернуть вправо <span class="program-fixed-number">90°</span></div>`;
      let blocks;
      if(p.pattern==='line') {
        const line=lineSensors(state.robot);
        blocks=`<div class="program-block program-block-sensor">Считать датчик линии · ${line.count} шт. <span class="program-fixed-number">${line.pins.join(' · ')}</span></div><div class="program-block program-block-motion"><span>${line.count===1?'Следовать краю линии':'Следовать по линии'}</span>${numeric('speed',p.speed,0,100,'%')}</div><div class="program-block program-block-control program-block-small">${line.count===1?'Один датчик: начать на краю полосы':'Если линия потеряна — стоп'}</div><div class="program-line-status">${state.sim?.lineDetected?'Линия обнаружена':'Поставьте робота на линию'}</div>`;
      }
      else if(p.pattern==='square') blocks=square;
      else if(p.pattern==='straight'||!p.avoid) blocks=drive;
      else blocks=drive+condition;
      body.innerHTML=`<nav class="program-palette" aria-label="Категории блоков">${categories.map(([key,label,color])=>`<button type="button" data-category="${key}" class="${category===key?'is-active':''}"><i style="--category-color:${color}"></i>${label}</button>`).join('')}<div class="program-palette-detail"></div></nav><div class="program-workspace"><div class="program-block-stack"><div class="program-event"><span class="program-play-triangle"></span>Когда запуск</div><div class="program-loop"><div class="program-loop-head"><span class="program-loop-icon">↻</span>${p.pattern==='square'?'Повторять квадрат':'Повторять всегда'}</div><div class="program-loop-body">${blocks}</div><div class="program-loop-foot"></div></div></div><div class="program-workspace-note">Меняйте значения в блоках — они управляют демонстрацией</div></div>`;
      renderPalette(p);
      applyZoom();
    }
    function sensorDistanceMarkup() { return Number.isFinite(state.sim?.distance) ? `${Math.round(state.sim.distance*100)} <small>см</small>` : '—'; }
    function renderPalette(p) {
      const detail=body.querySelector('.program-palette-detail');if(!detail)return;
      const content={
        motion:`<p>Движение</p><button type="button" class="program-palette-action" data-action="slow">Медленнее · 30%</button><button type="button" class="program-palette-action" data-action="fast">Быстрее · 80%</button><button type="button" class="program-palette-action" data-action="turn">Поворот · 90°</button>`,
        sensors:`<p>Передний дальномер</p><div class="program-live-distance">${sensorDistanceMarkup()}</div><p>Датчик линии</p><div class="program-line-status">${installed(state,'lineSensor')?(state.sim?.lineDetected?'Линия обнаружена':'Ожидание линии'):'Не установлен'}</div><button type="button" class="program-palette-action" data-action="line">Следовать по линии</button><button type="button" class="program-palette-action" data-action="avoid">${p.avoid?'Убрать условие':'Добавить условие'}</button>`,
        control:`<p>Готовые циклы</p><button type="button" class="program-palette-action" data-action="straight">Двигаться прямо</button><button type="button" class="program-palette-action" data-action="square">Проехать квадрат</button><button type="button" class="program-palette-action" data-action="line">Следовать по линии</button><button type="button" class="program-palette-action" data-action="obstacle">Объехать препятствие</button>`,
        logic:`<p>Условие</p><span class="program-palette-help">Если объект ближе заданного расстояния, робот останавливается и поворачивает.</span><button type="button" class="program-palette-action" data-action="avoid">${p.avoid?'Выключить условие':'Включить условие'}</button>`,
        variables:`<p>Параметры программы</p><dl><dt>Скорость</dt><dd>${p.speed}%</dd><dt>Дистанция</dt><dd>${p.threshold} см</dd><dt>Поворот</dt><dd>${p.turn}°</dd></dl>`
      };
      detail.innerHTML=content[category];
    }
    function renderCpp(p) {
      body.innerHTML=`<div class="program-source"><div class="program-source-title"><span><span class="program-code-file-icon">&lt;/&gt;</span> robot.ino</span><button type="button" data-action="reset-code">Из блоков</button><button type="button" data-action="copy-code">Копировать</button></div><div class="program-code-wrap"><div class="program-line-numbers" aria-hidden="true"></div><textarea class="program-code" spellcheck="false" aria-label="Arduino C++ — текстовый предпросмотр"></textarea></div><p class="program-code-note">C++ можно редактировать и копировать. В этом прототипе демонстрация выполняет программу из блоков.</p></div>`;
      const textarea=body.querySelector('textarea');textarea.value=p.cppCustom??arduinoCode(p,state.robot);lineNumbers(textarea.value);applyZoom();
    }
    function lineNumbers(value) {const el=body.querySelector('.program-line-numbers');if(el)el.textContent=Array.from({length:value.split('\n').length},(_,i)=>i+1).join('\n');}
    function applyZoom() {const stack=body.querySelector('.program-block-stack');if(stack)stack.style.transform=`scale(${zoomLevel})`;body.querySelectorAll('.program-code,.program-line-numbers').forEach(el=>{el.style.fontSize=`${14*zoomLevel}px`;el.style.lineHeight='1.7';});container.querySelector('.program-zoom span').textContent=`${Math.round(zoomLevel*100)}%`;}
    function setState(next) {
      state=next;const p=getProgram();
      const mode=p.mode==='cpp'?'cpp':'blocks';
      container.querySelectorAll('[data-mode]').forEach(button=>{button.classList.toggle('is-active',button.dataset.mode===mode);button.setAttribute('aria-selected',String(button.dataset.mode===mode));});
      const template=container.querySelector('[data-template]');if(document.activeElement!==template)template.value=p.pattern||'avoid';
      const nextSignature=JSON.stringify([mode,p.speed,p.threshold,p.turn,p.avoid,p.pattern,state.robot?.parts,state.robot?.lineSensorCount,state.robot?.specs?.lineSensor]);
      const editing=body.contains(document.activeElement)&&document.activeElement.matches('input,textarea');
      if(currentMode!==mode){currentMode=mode;if(mode==='cpp')renderCpp(p);else renderBlocks(p);signature=nextSignature;}
      else if(mode==='blocks'&&signature!==nextSignature&&!editing){renderBlocks(p);signature=nextSignature;}
      else if(mode==='cpp'){
        const textarea=body.querySelector('textarea');const code=p.cppCustom??arduinoCode(p,state.robot);if(document.activeElement!==textarea&&textarea.value!==code){textarea.value=code;lineNumbers(code);}
      }
      const running=Boolean(state.sim?.running);
      const execution=container.querySelector('.program-execution');execution.classList.toggle('is-running',running);execution.querySelector('span').textContent=mode==='cpp'?'Текстовый предпросмотр':running?'Выполняется программа':'Готово к запуску';
      body.querySelectorAll('.program-line-status').forEach(el=>{el.textContent=!installed(state,'lineSensor')?'Установите датчик линии':state.circuit?.lineSensorConnected===false?'Датчик линии отключён':state.sim?.lineDetected?'Линия обнаружена':'Поставьте робота на линию';el.classList.toggle('detected',Boolean(state.sim?.lineDetected));});
      const liveDistance=body.querySelector('.program-live-distance');if(liveDistance)liveDistance.innerHTML=`${sensorDistanceMarkup()}`;
      const activeBlock=body.querySelector('[data-block="condition"]');if(activeBlock)activeBlock.classList.toggle('is-current',running&&state.sim?.distance<p.threshold/100);
    }
    function click(event) {
      const button=event.target.closest('button');if(!button)return;
      if(button.dataset.mode){update({mode:button.dataset.mode});return;}
      if(button.dataset.zoom){zoom(Number(button.dataset.zoom));return;}
      if(button.dataset.category){category=button.dataset.category;body.querySelectorAll('[data-category]').forEach(b=>b.classList.toggle('is-active',b.dataset.category===category));renderPalette(getProgram());return;}
      const p=getProgram();
      switch(button.dataset.action){
        case 'slow':update({speed:30,cppCustom:null});break;
        case 'fast':update({speed:80,cppCustom:null});break;
        case 'turn':update({turn:90,cppCustom:null});break;
        case 'avoid':update({avoid:!p.avoid,pattern:p.avoid?'straight':'avoid',cppCustom:null});break;
        case 'straight':update({pattern:'straight',avoid:false,cppCustom:null});break;
        case 'square':update({pattern:'square',avoid:false,turn:90,cppCustom:null});break;
        case 'line':update({pattern:'line',avoid:false,cppCustom:null});break;
        case 'obstacle':update({pattern:'avoid',avoid:true,cppCustom:null});break;
        case 'reset-code':update({cppCustom:null});{const ta=body.querySelector('textarea');if(ta){ta.value=arduinoCode(getProgram(),state.robot);lineNumbers(ta.value);}}break;
        case 'copy-code':{const ta=body.querySelector('textarea');if(!ta)break;const original=button.textContent;const value=ta.value;if(navigator.clipboard?.writeText){navigator.clipboard.writeText(value).then(()=>{button.textContent='Скопировано';setTimeout(()=>button.textContent=original,1600);}).catch(()=>{ta.focus();ta.select();button.textContent='Выделено';});}else{ta.focus();ta.select();try{document.execCommand('copy');button.textContent='Скопировано';}catch{button.textContent='Выделено';}setTimeout(()=>button.textContent=original,1600);}break;}
      }
    }
    function input(event){
      const el=event.target;
      if(el.matches('[data-value]')){const key=el.dataset.value;const ranges={speed:[0,100],threshold:[5,150],turn:[15,180]};if(el.value==='')return;update({[key]:clamp(el.value,...ranges[key]),cppCustom:null});}
      if(el.matches('textarea.program-code')){lineNumbers(el.value);update({cppCustom:el.value});}
    }
    function change(event){if(event.target.matches('[data-template]')){const pattern=event.target.value;update({pattern,avoid:pattern==='avoid',turn:90,cppCustom:null});}else if(event.target.matches('[data-value]')){const p=getProgram();event.target.value=p[event.target.dataset.value];signature='';setState(state);}}
    function focusout(){setTimeout(()=>{if(currentMode==='blocks'&&!body.contains(document.activeElement)){signature='';setState(state);}},0);}
    function scroll(event){if(event.target.matches('textarea.program-code')){const ln=body.querySelector('.program-line-numbers');ln.scrollTop=event.target.scrollTop;}}
    function zoom(amount){zoomLevel=clamp(zoomLevel+Number(amount)*.1,.65,1.4);applyZoom();}
    function fit(){zoomLevel=1;applyZoom();}
    const listeners={click,input,change,focusout};
    for(const [event,handler] of Object.entries(listeners))container.addEventListener(event,handler);
    container.addEventListener('scroll',scroll,true);
    setState(state);
    return {setState,zoom,fit,getCode:()=>body.querySelector('textarea')?.value??arduinoCode(getProgram(),state.robot),dispose(){for(const [event,handler]of Object.entries(listeners))container.removeEventListener(event,handler);container.removeEventListener('scroll',scroll,true);container.innerHTML='';container.classList.remove('program-editor');}};
  }
  window.RoboticsEditors={createCircuit,createProgram,arduinoCode};
})();
