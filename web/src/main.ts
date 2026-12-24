import './style.css';
import { CAR, CREEP_SPEED_KMH, STEP, Simulation, carRect, isInside, normalizeAngle, parkingSideLabel, type CurbExercise, type ParkingAssessment, type ParkingSide, type Input, type Point, type Scenario, type Vehicle } from './simulation';
import { curbExercises, scenarios, scenarioForVehicle } from './scenarios';
import { DEFAULT_VEHICLE, VEHICLE_MODELS, getVehicleSpec, type VehicleModelId } from './vehicles';
import { ProximityAudio } from './proximity-audio';
import { DEFAULT_ROAD_WIDTH, ROAD_WIDTHS, type RoadWidthId } from './road-widths';
import { ParkingRenderer, type ViewMode } from './renderer';
import { STEERING_PRESETS, describeSteering, steeringToWheel, wheelToSteering } from './steering';
import { parkingCue, parkingSuggestions } from './parking-coach';
import { assessCurbPractice, curbClearances, CURB_PRACTICE_GOAL } from './curb-clearance';
import type { RouteGoal, RouteRequest, RouteResult, RouteStep } from './parking-route';
import { GUIDE_DISTANCE, GUIDE_DISTANCES, predictVehicle } from './guides';
import { routeFollowCue, routeStopOffset, routeTurnLabel } from './route-follow';
import { RouteFollowSpeech } from './route-follow-speech';
import type { ReplayRouteStop } from './replay';

const svg=(body:string,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const icons={
  sound:svg('<path d="m11 5-5 4H3v6h3l5 4V5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>'),
  back:svg('<path d="m14 6-6 6 6 6M8 12h12"/>'),
  reset:svg('<path d="M3 10a9 9 0 1 1 1.5 7M3 4v6h6"/>'),
  help:svg('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01"/>'),
  keyboard:svg('<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M7 16h10"/>'),
  top:svg('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 4v16M15 4v16M4 9h16M4 15h16"/>'),
  outside:svg('<path d="m12 3 9 5-9 5-9-5 9-5ZM3 12l9 5 9-5M3 16l9 5 9-5"/>'),
  pause:svg('<path d="M8 5v14M16 5v14"/>'),
  play:svg('<path d="m9 5 11 7-11 7V5Z"/>'),
  check:svg('<path d="m5 12 4 4L19 6"/>'),
  close:svg('<path d="m6 6 12 12M6 18 18 6"/>'),
  wheel:svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M3 11h6.5m5 0H21M12 14.5V21"/>'),
  left:svg('<path d="m9 6-6 6 6 6M3 12h18"/>'),
  right:svg('<path d="m15 6 6 6-6 6M21 12H3"/>'),
  target:svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  brake:svg('<circle cx="12" cy="12" r="6"/><path d="M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14M9 12h6"/>'),
  guides:svg('<path d="M6 20c0-7 1-12 4-16M18 20c0-7-1-12-4-16"/>'),
  route:svg('<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h8a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h8"/>'),
};
const diagram=(parallel:boolean)=>`<svg class="scenario-diagram" viewBox="0 0 100 72" fill="none" aria-hidden="true"><path d="${parallel?'M10 24v39h80V24M33 24v39M67 24v39':'M10 18v45h80V18M33 18v45M67 18v45'}" stroke="#76867a" stroke-width="1.5"/><rect x="${parallel?'37':'39'}" y="${parallel?'33':'27'}" width="${parallel?'26':'22'}" height="${parallel?'18':'31'}" rx="4" fill="#d7eb98"/><path d="${parallel?'M51 28c0-15 23-15 33-15':'M50 23c0-12 18-13 34-13'}" stroke="#d7eb98" stroke-width="1.5" stroke-dasharray="3 3"/><rect x="14" y="32" width="15" height="25" rx="3" fill="#65766a"/><rect x="72" y="32" width="14" height="25" rx="3" fill="#65766a"/></svg>`;
const steeringWheel=`<svg viewBox="0 0 200 200" fill="none" aria-hidden="true"><defs><linearGradient id="wheel-rim" x1="30" y1="18" x2="170" y2="185" gradientUnits="userSpaceOnUse"><stop stop-color="#687269"/><stop offset=".25" stop-color="#252e29"/><stop offset=".7" stop-color="#101713"/><stop offset="1" stop-color="#535e53"/></linearGradient><linearGradient id="wheel-metal" x1="100" y1="72" x2="100" y2="160" gradientUnits="userSpaceOnUse"><stop stop-color="#adb6a2"/><stop offset=".45" stop-color="#5e6e5b"/><stop offset="1" stop-color="#303d32"/></linearGradient></defs><circle cx="100" cy="100" r="83" fill="#131d17" stroke="#0b110d" stroke-width="25"/><circle cx="100" cy="100" r="81" stroke="url(#wheel-rim)" stroke-width="21"/><circle cx="100" cy="100" r="68" stroke="#768471" stroke-opacity=".35" stroke-width="2"/><path d="m23 76 57 11 9 23-65-13Zm154 0-57 11-9 23 65-13ZM87 119h26l-4 64H91Z" fill="url(#wheel-metal)" stroke="#243229" stroke-width="2"/><circle cx="100" cy="100" r="33" fill="#28372b" stroke="#0d160f" stroke-width="4"/><circle cx="100" cy="100" r="27" stroke="#728263"/><path d="M95 112V87h9a7 7 0 0 1 0 14h-9" stroke="#d8eb93" stroke-width="3" stroke-linecap="round"/><rect x="96" y="9" width="8" height="22" rx="3" fill="#d8eb93"/><path d="M39 47a79 79 0 0 1 39-24" stroke="#c8d0b8" stroke-opacity=".24" stroke-width="3" stroke-linecap="round"/></svg>`;

document.querySelector<HTMLDivElement>('#app')!.innerHTML=`
  <header class="app-header">
    <button class="brand" data-action="home" aria-label="慢慢停，返回项目选择"><span class="brand-symbol"><img src="/logo.svg" width="46" height="46" alt="" /></span><span>慢慢停<small>PARKING PRACTICE</small></span></button>
    <div class="header-center"><span class="header-line"></span>给车感一点练习的时间<span class="header-line"></span></div>
    <div class="header-actions"><select id="practice-mode" class="practice-mode" aria-label="练习模式"><option value="free">自由练习</option><option value="guided">分步引导</option></select><label class="vehicle-picker"><span>车型</span><select id="vehicle-select" aria-label="选择车型，切换后重新练习">${Object.values(VEHICLE_MODELS).map(v=>`<option value="${v.id}" ${v.id===DEFAULT_VEHICLE?'selected':''}>${v.name} · ${v.length.toFixed(2)} × ${v.width.toFixed(2)} m</option>`).join('')}</select></label><label class="road-picker"><span>道路</span><select id="road-select" aria-label="选择道路宽度，切换后重新练习">${Object.entries(ROAD_WIDTHS).map(([id,p])=>`<option value="${id}" ${id===DEFAULT_ROAD_WIDTH?'selected':''}>${p.name} · ${p.parallel.toFixed(1)} m</option>`).join('')}</select></label><div class="traffic-picker" role="group" aria-label="周围车辆"><span>周围车辆</span><button data-traffic="on" class="active" aria-pressed="true" title="车位旁与通道对侧停放邻车">有车</button><button data-traffic="off" aria-pressed="false" title="移除邻车，保留车位与场地边界">无车</button></div><button class="sound-toggle quiet-button" id="sound-toggle" data-action="sound" aria-label="接近提示音" aria-pressed="true" title="接近障碍提示音：开启">${icons.sound}<span id="sound-label">提示音开</span></button><button class="quiet-button help-button" data-action="help" aria-label="操作指南">${icons.help}<span>操作指南</span></button></div>
  </header>
  <main class="workspace" id="workspace" data-screen="home" data-guides="on" data-review="off" data-parking-side="right">
    <aside class="welcome-panel" id="welcome">
      <div class="eyebrow"><span class="tiny-square"></span>你的在线停车练习场</div>
      <h1>把每一把，<br><em>都停好。</em></h1>
      <p class="intro">慢一点，看清楚。<br>在反复练习里，找到停车的感觉。</p>
      <div class="parking-direction" role="group" aria-labelledby="parking-direction-label">
        <span id="parking-direction-label">车位方向</span>
        <div class="parking-direction-options">
          <button type="button" data-parking-side="left" aria-pressed="false">左侧</button>
          <button type="button" data-parking-side="right" aria-pressed="true">右侧</button>
        </div>
      </div>
      <div class="scenario-options" aria-label="选择练习项目">
        ${Object.values(scenarios).map(s=>`<button class="scenario-card ${s.project==='parallel'?'featured':''}" data-start="${s.id}">${diagram(s.project==='parallel')}<span class="card-content"><span class="card-title">${s.title}</span><span class="card-description">${s.short}</span><span class="card-cta">开始练习 <span class="start-dot">${icons.play}</span></span></span></button>`).join('')}
        <section class="curb-exercise-picker" aria-labelledby="curb-exercise-title">
          <h2 id="curb-exercise-title">贴边微调</h2>
          <div class="curb-exercise-options">
            ${Object.entries(curbExercises).map(([id, { label }]) => `<button type="button" data-curb-exercise="${id}">${label}</button>`).join('')}
          </div>
        </section>
      </div>
      <div class="welcome-note">${icons.wheel}<div>屏幕方向盘与踏板，直接开练<small id="vehicle-description">SUV · 长 4.90 m · 宽 1.95 m · 轴距 2.90 m</small></div></div>
      <p class="scope-note">练习空间感与动作顺序，实际驾驶仍需在教练指导下练习。</p>
    </aside>
    <aside class="practice-panel hidden" id="practice-panel">
      <button class="back-button" data-action="home">${icons.back}返回练习场</button>
      <div class="eyebrow" id="exercise-english">PARALLEL PARKING</div>
      <h1 class="exercise-title" id="exercise-title">侧方停车</h1>
      <p class="exercise-description" id="exercise-description"></p>
      <div class="guide-heading"><span>入位小提示</span><button class="text-button" data-action="tips" aria-expanded="true">收起</button></div>
      <ol class="tips-list" id="tips-list"></ol>
      <div class="practice-reminder">${icons.target}<p>可以停下来，也可以前进修正。<br>先看清空间关系，再慢慢入位。</p></div>
      <div class="keyboard-note"><kbd>W</kbd>行驶 <kbd>A</kbd><kbd>D</kbd>转向<br><kbd>C</kbd>回正 <kbd>空格</kbd>刹车</div>
    </aside>
    <section class="scene-column" aria-label="停车练习区域">
      <div class="scene-toolbar">
        <div class="scene-heading"><span class="field-dot"></span><span id="scene-label">右侧侧方停车 · SUV 预览</span><span class="preview-tag" id="preview-tag">3D PREVIEW</span></div>
        <div class="scene-actions">
          <div class="view-switch" aria-label="切换视角"><button data-view="top">${icons.top}<span>俯视</span></button><button data-view="outside" class="active">${icons.outside}<span>车外</span></button></div>
          <div class="guide-controls practice-only" role="group" aria-label="辅助线设置">
            <button class="guides-toggle active" data-action="guides" aria-label="预测辅助线" aria-pressed="true" title="切换预测辅助线（G）">${icons.guides}<span>辅助线</span></button>
            <select id="guide-distance" aria-label="虚线车框预测距离" title="虚线车框预测距离">
              ${GUIDE_DISTANCES.map(distance => distance === GUIDE_DISTANCE
                ? `<option value="${distance}" selected>最远</option>`
                : `<option value="${distance}">${distance} m</option>`).join('')}
            </select>
          </div>
          <button class="guides-toggle route-toggle practice-only" id="route-toggle" data-action="route" aria-pressed="false" aria-controls="route-panel" title="从当前位置查看参考路线">${icons.route}<span>停车路线</span></button>
          <span class="toolbar-separator practice-only"></span>
          <button class="icon-button practice-only" data-action="pause" aria-label="暂停练习" title="暂停（Esc）">${icons.pause}</button>
          <button class="icon-button practice-only" data-action="reset" aria-label="重新练习" title="重练（T）">${icons.reset}</button>
        </div>
      </div>
      <div class="stage" id="stage" tabindex="0" aria-label="驾驶操作区域，W 行驶，A D 转向，C 回正，空格刹车">
        <div id="world"></div>
        <div class="scene-watermark">PARKING<br><span>PRACTICE FIELD</span></div>
        <div class="scene-legend"><span><i class="legend-car"></i>你的车辆</span><span><i class="legend-target"></i>目标车位</span></div>
        <div class="preview-caption" id="preview-caption"><span class="caption-rule"></span><div>让练习，变得轻松一点。<small>两个停车场景，两种观察视角。</small></div></div>
        <div class="feedback practice-only" id="feedback" role="status" aria-live="polite"><span class="feedback-icon">${icons.target}</span><div><span id="coach-step" class="coach-step hidden"></span><strong id="feedback-title"></strong><span id="feedback-detail"></span></div></div>
        <div class="telemetry practice-only"><div class="speed"><strong id="speed">0.0</strong><span>km/h</span><b id="gear-badge">R</b></div><div class="stat-line"><span><span class="stat-prefix">最近</span>障碍</span><strong id="distance">—</strong></div><div class="stat-line"><span><span class="stat-prefix">方向</span>偏差</span><strong id="angle">0°</strong></div>
          <div class="stat-line travel-readout"><span>本段</span><strong id="travel-distance">0 cm</strong></div>
          <div class="curb-readouts hidden" id="curb-readouts" role="group" aria-label="实时路沿余量"><span>车头距路沿 <strong id="curb-front">—</strong></span><span>车尾距路沿 <strong id="curb-rear">—</strong></span></div>
        </div>
        <div class="session-stats practice-only"><span>用时 <b id="time">00:00</b></span><span>碰撞 <b id="collision-count">0</b></span><span>越线 <b id="crossing-count">0</b></span></div>
        <div class="stage-toast hidden" id="toast" role="status"></div>
        <div class="stage-overlay hidden" id="overlay"><section class="overlay-card" id="pause-card"><div class="overlay-symbol">${icons.pause}</div><span class="eyebrow">TAKE YOUR TIME</span><h2>休息一下，再继续</h2><p>车辆已停止，练习进度为你保留。</p><button class="primary-button" data-action="resume">继续练习</button><button class="text-button" data-action="home">返回练习场</button></section></div>
        <div class="stage-overlay hidden" id="error-overlay"><section class="overlay-card"><div class="overlay-symbol">${icons.outside}</div><h2>暂时无法打开 3D 场景</h2><p>请使用支持 WebGL 2 的桌面浏览器，并开启硬件加速后重试。</p><button class="primary-button" data-action="retry">重新加载</button></section></div>
      </div>
      <section class="control-deck practice-only" aria-label="虚拟驾驶控制台">
        <div class="deck-heading"><strong>${icons.wheel}虚拟驾驶控制台</strong><span id="guide-status" role="status">黄线轮迹 · 虚线框为预测位置</span></div>
        <div class="gear-control"><span class="control-label">挡位选择</span><div class="gear-buttons"><button data-gear="D" title="前进挡（1）" aria-label="切换前进挡"><span class="gear-letter">D</span><small>前进 <kbd>1</kbd></small><i class="gear-light" aria-hidden="true"></i></button><button data-gear="R" class="selected" title="倒车挡（2）" aria-label="切换倒车挡"><span class="gear-letter">R</span><small>倒车 <kbd>2</kbd></small><i class="gear-light" aria-hidden="true"></i></button></div><span class="gear-note">停稳后换挡</span></div>
        <div class="steering-control"><div class="wheel-display"><div class="steering-wheel" id="steering-wheel" role="slider" tabindex="0" aria-label="虚拟方向盘，拖动转向" aria-orientation="horizontal" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0" aria-valuetext="方向已回正" aria-describedby="steering-hint"><span class="wheel-indicator" id="wheel-indicator">${steeringWheel}</span></div><span class="control-label" id="steering-label">方向已回正</span></div><div class="steering-buttons-wrap"><span id="steering-hint" class="steering-hint">半圈 180°，一圈 360°，打满 540°；均从回正位置算起，重复点击不累加。</span><div class="steer-buttons"><button class="hold-button" data-hold="left" aria-label="按住向左转向">${icons.wheel}<strong>左转</strong><kbd>A</kbd></button><button class="center-button" data-action="center" aria-label="方向回正">${icons.reset}<strong>回正</strong><kbd>C</kbd></button><button class="hold-button" data-hold="right" aria-label="按住向右转向">${icons.wheel}<strong>右转</strong><kbd>D</kbd></button></div><div class="steering-presets" role="group" aria-label="从回正设置方向盘角度">${[1,-1].flatMap(side=>STEERING_PRESETS.map(p=>`<button data-steering="${side*p.degrees}" aria-label="${side===1?'左':'右'}${p.label}" aria-pressed="false" title="从回正位置向${side===1?'左':'右'}转 ${p.degrees}°"><span>${side===1?'左':'右'}</span>${p.label}</button>`)).join('')}</div></div></div>
        <div class="pedal-area">
          <button type="button" class="creep-toggle" id="creep-toggle" data-action="creep" aria-label="慢挪" aria-pressed="false" title="慢挪时前进与倒车限速 ${CREEP_SPEED_KMH} km/h">
            <strong>慢挪</strong><small>${CREEP_SPEED_KMH} km/h</small>
          </button>
          <div class="pedal-control">
            <button class="brake-button hold-button" data-hold="brake" aria-label="按住刹车"><span class="pedal-face" aria-hidden="true"><i></i><i></i><i></i><i></i></span><strong>刹车</strong><span class="pedal-note">按住制动 <kbd>空格</kbd></span></button>
            <button class="drive-button hold-button" data-hold="drive" aria-label="按住行驶"><span class="pedal-face" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><strong id="drive-label">倒车</strong><span class="pedal-note">按住行驶 <kbd>W</kbd></span></button>
          </div>
        </div>
        <div class="finish-row">
          <p id="finish-hint">可继续调整，停稳后确认停车。</p>
          <div class="route-panel hidden" id="route-panel">
            <div class="route-copy">
              <div class="route-modes" id="route-modes" role="group" aria-label="停车路线目标">
                <button data-action="route-parking" id="route-parking" aria-pressed="true">入位路线</button>
                <button data-action="route-curb" id="route-curb" aria-pressed="false">靠路沿一点</button>
              </div>
              <p id="route-step" role="status"></p>
              <div class="route-execution">
                <p id="route-detail"></p>
                <button type="button" class="hidden" id="route-follow" data-action="route-follow" aria-pressed="false" title="核对操作，停稳到位后自动切段">跟练</button>
                <button type="button" class="hidden" id="route-voice" data-action="route-voice" aria-label="跟练语音" aria-pressed="false" title="跟练语音">${icons.sound}<span>语音</span></button>
                <button type="button" class="hidden" id="route-demo" data-action="route-demo">演示这一步</button>
              </div>
              <p id="route-note" class="hidden"></p>
            </div>
            <div class="route-actions">
              <button data-action="route-prev" id="route-prev" aria-label="上一段" title="上一段">${icons.left}</button>
              <button data-action="route-next" id="route-next" aria-label="下一段" title="下一段">${icons.right}</button>
              <button data-action="route-replan" id="route-replan" title="从当前位置重算路线">重算</button>
            </div>
          </div>
          <button class="finish-button" id="finish-button" data-action="finish" aria-describedby="finish-hint">${icons.check}停车完毕</button>
        </div>
      </section>
      <section class="review-panel hidden" id="review-panel" aria-label="停车现场复盘"><div class="review-heading"><div><strong id="review-title">停车现场</strong><p id="review-summary"></p></div><span class="review-lock">已结束 · 仅查看</span></div><div class="review-clearances">${[['front','车头前方净空'],['rear','车尾后方净空'],['left','车位左线余量'],['right','车位右线余量']].map(([id,label])=>`<div><span>${label}</span><strong id="clearance-${id}">—</strong></div>`).join('')}</div><p class="review-explanation">前后显示障碍净空，左右显示车位边线余量；超出车位会单独标出。可切换视角观察。</p><div class="review-actions"><button class="primary-button" data-action="show-result">返回结果</button><button class="quiet-button" data-action="reset">${icons.reset}再练一次</button></div></section>
      <section class="replay-panel hidden" id="replay-panel" aria-labelledby="replay-title">
        <div class="replay-heading"><h2 id="replay-title">本次回放</h2><span id="replay-vehicle"></span></div>
        <p class="replay-notice" id="replay-notice" role="status"></p>
        <div class="replay-scrubber">
          <input id="replay-progress" type="range" min="0" max="1" step="any" value="0" aria-label="回放进度">
          <div class="replay-ticks" id="replay-ticks" aria-hidden="true"></div>
        </div>
        <div class="replay-actions">
          <button class="replay-play" id="replay-play" data-action="toggle-replay">${icons.play}播放</button>
          <span class="replay-time" id="replay-time">00:00.0 / 00:00.0</span>
          <button class="quiet-button" data-action="show-result">返回结果</button>
        </div>
        <div class="replay-events hidden" id="replay-events" role="group" aria-label="跳到回放事件"></div>
      </section>
      <div class="scene-footer"><span id="footer-note">先选一个项目，开始今天的练习</span><span>慢一点，也没关系。</span></div>
    </section>
  </main>
  <dialog id="result-dialog" aria-labelledby="result-title"><div id="result-card"><div class="result-heading"><span class="eyebrow" id="result-eyebrow">PARKING REVIEW</span><span id="result-mode"></span></div><h2 id="result-title">停车评估</h2><div class="score-total" id="result-score-total"><strong id="result-score">0</strong><span>/ 100</span><b id="result-grade"></b></div><p id="result-caption"></p><div id="score-items" class="score-items"></div><p id="result-position" class="result-position"></p><p id="result-rule" class="result-rule"></p><section class="result-coaching" id="result-coaching" aria-labelledby="result-coaching-title"><h3 id="result-coaching-title">下一把怎么调整</h3><ul id="result-coaching-list"></ul></section>
    <section class="result-route-review hidden" id="result-route-review" aria-labelledby="result-route-review-title"><h3 id="result-route-review-title">逐段复盘</h3><ul class="route-stop-list" id="result-route-stops"></ul></section>
    <div class="result-stats"><div><strong id="result-time"></strong><span>本次用时</span></div><div><strong id="result-collisions"></strong><span>碰撞次数</span></div><div><strong id="result-crossings"></strong><span>越线次数</span></div></div><div class="result-view-actions"><button class="inspect-button" data-action="inspect">${icons.target}查看停车现场</button><button class="inspect-button hidden" id="result-replay" data-action="replay">${icons.play}回放本次</button></div><button class="primary-button" data-action="reset">再练一次</button><button class="text-button" data-action="home">换个项目</button></div></dialog>
  <dialog id="help-dialog"><div class="dialog-heading"><h2>先熟悉，再出发。</h2><button class="icon-button" data-action="close-help" aria-label="关闭操作指南">${icons.close}</button></div><p>用鼠标或手指拖动方向盘，点击 D/R 换挡，按住行驶踏板移动，松开后减速。车速旁的“本段”记录从开始移动到再次停稳的距离。可以同时按住转向按钮与行驶踏板；刹车优先。</p><div class="help-grid">${[['W / ↑','按住行驶'],['A / ←','向左转向'],['D / →','向右转向'],['C','方向回正'],['空格','刹车'],['1 / 2','D / R 换挡'],['V','切换视角'],['G','辅助线开关'],['Esc','暂停 / 继续'],['T','重新练习']].map(([key,label])=>`<div><kbd>${key}</kbd><span>${label}</span></div>`).join('')}</div><div class="help-callout">快捷按钮设为从回正算起的半圈 180°、一圈 360°、打满 1.5 圈 540°，重复点击不累加；左右都可以选择。松开方向盘后保留角度，点击“回正”回到中间。请停稳后换挡。</div><p class="help-secondary">黄线显示保持当前转角时的轮迹，D 挡看前轮，R 挡看后轮。用「辅助线」旁的 0.5 m、1 m 或「最远」切换虚线车框，查看相应距离后的位置和朝向。轮迹最长 ${GUIDE_DISTANCE} 米，碰撞预判会把轮迹和车框截在障碍前。</p><div class="audio-help"><p>接近障碍 1.2 米内会发出滴滴声，越近越急。车辆停下或暂停后停止提示，可随时静音。切换车型会重新开始当前练习。</p><button class="quiet-button" data-action="audition">${icons.sound}试听提示音</button><span id="audio-message" role="status"></span></div><p class="help-secondary">倒库的库口、侧方车位靠道路的一边可以通行。碰撞会立即结束本次练习。正常停车不会自动结束，停稳后点击“停车完毕”提交；按完整入位 40、车身方向 25、停放位置 25、操作规范 10 分评估。未完整入位或方向偏差超过 5°，总分最高 59 分。页头可切换“分步引导”和“自由练习”，切换时保留当前进度。顶部可选有车 / 无车和三档道路净宽，切换这些设置后重新练习。结束后点击“查看停车现场”可检查接触点和距离，车辆与分数保持不变。</p><button class="primary-button" data-action="close-help">知道了</button></dialog>
`;

const el=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const text=(id:string,value:string)=>{const node=el(id);if(node.textContent!==value)node.textContent=value;};
const visible=(id:string,show:boolean)=>el(id).classList.toggle('hidden',!show);
const formatTime=(time:number)=>`${Math.floor(time/60).toString().padStart(2,'0')}:${Math.floor(time%60).toString().padStart(2,'0')}`;
const formatClearance = (meters: number) => {
  const cm = Math.round(meters * 100);
  return cm < 0 ? `超出 ${-cm} cm` : `${cm} cm`;
};
const curbGoalRange = `${CURB_PRACTICE_GOAL.minGap * 100}–${CURB_PRACTICE_GOAL.maxGap * 100} cm`;
const formatReplayTime=(time:number)=>{
  const tenths=Math.floor(time*10+1e-8);
  return `${formatTime(tenths/10)}.${tenths%10}`;
};
type ReviewMode='off'|'scene'|'replay';
let screen:'home'|'practice'='home';
let modelId:VehicleModelId=DEFAULT_VEHICLE;
let parkingSide:ParkingSide='right';
let nearbyCars=true;let roadWidth:RoadWidthId=DEFAULT_ROAD_WIDTH;let reviewMode:ReviewMode='off';let presentedResult:ParkingAssessment|undefined;
let replayTime=0, replayPlaying=false;
let replayStop: ReplayRouteStop | undefined;
let current=scenarioForVehicle('parallel-right',modelId,nearbyCars,roadWidth);let sim=new Simulation(current,modelId);
const proximityAudio=new ProximityAudio();
const routeSpeech = new RouteFollowSpeech(() => {
  updateRouteVoiceButton();
  toast('当前设备的跟练语音暂时不可用。');
});
let preferredView:ViewMode='top';let renderer:ParkingRenderer|undefined;
let guidesEnabled=true;
let creepEnabled=false;
let curbCreepEnabled=true;
const isCreeping=()=>current.curbExercise ? curbCreepEnabled : creepEnabled;
let routeOpen=false, routeSteps:RouteStep[]|undefined, routeIndex=0, routeWorker:Worker|undefined;
let routeGoal:RouteGoal='parking';
let routeDemo: { step: RouteStep; duration: number; progress: number } | undefined;
let routeFollowStart: Point | undefined;
const modeSelect=el<HTMLSelectElement>('practice-mode');
modeSelect.addEventListener('change',updateHUD);
const guideDistanceSelect = el<HTMLSelectElement>('guide-distance');
guideDistanceSelect.addEventListener('change', () => {
  const distance = GUIDE_DISTANCES.find(value => String(value) === guideDistanceSelect.value);
  if (distance !== undefined) renderer?.setGuideDistance(distance);
});
let centerRequested=false;let accumulator=0,last=0,lastHUD=0,toastTimer=0;
type HoldAction='drive'|'brake'|'left'|'right';
const keys=new Set<string>(),pointers=new Map<number,HoldAction>(),buttonKeys=new Set<HoldAction>();
let steeringTarget:number|undefined;
let wheelDrag:{pointerId:number;angle:number;steering:number}|undefined;
const canDrive=()=>screen==='practice'&&(sim.phase==='ready'||sim.phase==='running');
const inputs=():Input=>{
  const held=new Set([...pointers.values(),...buttonKeys]);
  return {
    drive:keys.has('KeyW')||keys.has('ArrowUp')||held.has('drive'),
    brake:keys.has('Space')||held.has('brake'),
    left:keys.has('KeyA')||keys.has('ArrowLeft')||held.has('left'),
    right:keys.has('KeyD')||keys.has('ArrowRight')||held.has('right'),
    center:centerRequested,
    steeringTarget,
    creep:isCreeping(),
  };
};
function clearInputs(){stopRouteDemo();routeSpeech.stop();proximityAudio.stop();keys.clear();pointers.clear();buttonKeys.clear();wheelDrag=undefined;steeringTarget=undefined;centerRequested=false;document.querySelectorAll('.is-held,.is-dragging').forEach(b=>b.classList.remove('is-held','is-dragging'));accumulator=0;}
function requestCenter(){if(!canDrive())return;stopRouteDemo();steeringTarget=undefined;centerRequested=true;}
function setPreset(degrees:number){if(!canDrive())return;stopRouteDemo();for(const key of ['KeyA','KeyD','ArrowLeft','ArrowRight'])keys.delete(key);for(const [id,hold] of pointers)if(hold==='left'||hold==='right')pointers.delete(id);buttonKeys.delete('left');buttonKeys.delete('right');wheelDrag=undefined;el('steering-wheel').classList.remove('is-dragging');centerRequested=false;steeringTarget=wheelToSteering(degrees);updateHUD();el('stage').focus({preventScroll:true});}
function toggleGuides(){if(reviewMode!=='off')return;guidesEnabled=!guidesEnabled;el('workspace').dataset.guides=guidesEnabled?'on':'off';renderer?.setGuides(guidesEnabled);const button=document.querySelector<HTMLButtonElement>('[data-action="guides"]')!;button.classList.toggle('active',guidesEnabled);button.setAttribute('aria-pressed',String(guidesEnabled));updateHUD();el('stage').focus({preventScroll:true});}
function toast(message:string){text('toast',message);visible('toast',true);window.clearTimeout(toastTimer);toastTimer=window.setTimeout(()=>visible('toast',false),2200);}
function setView(view:ViewMode){renderer?.setView(view);if(screen==='practice'&&reviewMode==='off')preferredView=view;document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-pressed',String(b.dataset.view===view));});}
const formatRouteDistance=(distance:number)=>routeGoal==='curb'?`${Math.round(distance*100)} cm`:`${distance.toFixed(1)} m`;
function stopRouteDemo() {
  if (!routeDemo) return;
  routeDemo = undefined;
  renderer?.setRouteDemo();
}
function toggleRouteDemo() {
  const step = routeSteps?.[routeIndex];
  if (!current.curbExercise || !step || !canDrive()) return;
  if (routeDemo && routeDemo.progress < 1) {
    stopRouteDemo();
  } else {
    if (sim.vehicle.speed !== 0 || inputs().drive) return;
    routeSpeech.stop();
    const duration = Math.max(1.5, step.distance / (CREEP_SPEED_KMH / 3.6));
    routeDemo = { step, duration, progress: 0 };
    renderer?.setRouteDemo(step.poses[0]);
  }
  updateHUD();
  el('stage').focus({preventScroll:true});
}
function toggleRouteFollow() {
  if (!current.curbExercise || !routeSteps || !canDrive()) return;
  stopRouteDemo();
  const { x, y } = sim.vehicle;
  routeFollowStart = routeFollowStart ? undefined : { x, y };
  if (!routeFollowStart) routeSpeech.setEnabled(false);
  el('route-follow').setAttribute('aria-pressed', String(!!routeFollowStart));
  updateHUD();
  el('stage').focus({preventScroll:true});
}
function updateRouteVoiceButton() {
  const button = el<HTMLButtonElement>('route-voice');
  const speaking = routeSpeech.speaking;
  visible('route-voice', !!routeFollowStart && !!routeSteps?.[routeIndex]);
  button.setAttribute('aria-pressed', String(routeSpeech.enabled));
  button.dataset.speaking = String(!!speaking);
  button.disabled = !canDrive() || !routeSpeech.available;
  if (speaking) button.title = `正在播报「${speaking}」`;
  else if (routeSpeech.lastSpoken) button.title = `上次播报「${routeSpeech.lastSpoken}」`;
  else button.title = routeSpeech.available ? '跟练语音' : '当前浏览器不支持跟练语音';
}
function toggleRouteVoice() {
  if (!routeFollowStart || !routeSteps || !canDrive()) return;
  routeSpeech.setEnabled(!routeSpeech.enabled);
  updateHUD();
  el('stage').focus({preventScroll:true});
}
function curbRouteNote(step:RouteStep){
  const gaps=step.poses.map(pose=>curbClearances(carRect(pose),current));
  const {front,rear}=gaps[0];
  const frontSwings=gaps.some(gap=>gap.front-front>=.06);
  const rearSwings=gaps.some(gap=>gap.rear-rear>=.06);
  if(frontSwings&&rearSwings)return '这段先向通道让出转向空间，留意两端余量。';
  if(frontSwings)return '这段车头会先向通道外摆，留意前车。';
  if(rearSwings)return '这段车尾会暂时离路沿更远，留意后车。';
  const end=curbClearances(carRect(routeSteps!.at(-1)!.poses.at(-1)!),current);
  return `按路线摆平后，预计前后各留约 ${Math.round(end.front*100)} cm。`;
}
function updateRoutePanel(message='',detail='',finishRelease=false){
  stopRouteDemo();
  routeSpeech.newStep(finishRelease);
  const active=routeSteps?.[routeIndex];
  if (active && routeFollowStart) {
    const { x, y } = sim.vehicle;
    routeFollowStart = { x, y };
  }
  const turn=routeTurnLabel(active?.wheelDegrees ?? 0);
  text('route-step',active?`第 ${routeIndex+1} / ${routeSteps!.length} 段 · ${active.gear} ${active.gear==='D'?'前进':'倒车'} · ${turn} · 约 ${formatRouteDistance(active.distance)}`:message);
  text('route-detail',active?routeProgress(sim.vehicle,active):detail);
  const curbStep=active&&routeGoal==='curb';
  text('route-note',curbStep?curbRouteNote(active):'');
  visible('route-note',!!curbStep);
  visible('route-modes',current.project==='parallel');
  el('route-parking').setAttribute('aria-pressed',String(routeGoal==='parking'));
  el('route-curb').setAttribute('aria-pressed',String(routeGoal==='curb'));
  el('route-step').dataset.gear=active?.gear??'';
  visible('route-panel',routeOpen);
  visible('route-demo',!!active&&!!current.curbExercise);
  visible('route-follow',!!active&&!!current.curbExercise);
  el('route-follow').setAttribute('aria-pressed', String(!!routeFollowStart));
  delete el('route-detail').dataset.follow;
  visible('finish-hint',!routeOpen);
  el('workspace').dataset.route=routeOpen?'on':'off';
  el('workspace').dataset.routeVisible=String(!!active);
  el('route-toggle').classList.toggle('active',routeOpen);
  el('route-toggle').setAttribute('aria-pressed',String(routeOpen));
  renderer?.setParkingRoute(routeSteps??[],routeIndex);
}
function stopRouteSearch(){routeWorker?.terminate();routeWorker=undefined;}
function closeParkingRoute(){
  if(!routeOpen)return;
  routeFollowStart=undefined;
  routeSpeech.setEnabled(false);
  stopRouteSearch();routeOpen=false;routeSteps=undefined;routeIndex=0;routeGoal='parking';updateRoutePanel();
}
function nearRoutePose(vehicle:Vehicle, pose:Vehicle, distance:number, heading:number){
  return Math.hypot(vehicle.x-pose.x,vehicle.y-pose.y)<=distance &&
    Math.abs(normalizeAngle(vehicle.heading-pose.heading))<=heading;
}
function routeProgress(vehicle:Vehicle, step:RouteStep){
  let closest=.28, remaining=0, distanceToEnd=0;
  let onSegment=false, next:Vehicle|undefined;
  for(let i=step.poses.length-1;i>=0;i--){
    const pose=step.poses[i];
    if(next)distanceToEnd+=Math.hypot(next.x-pose.x,next.y-pose.y);
    next=pose;
    const distance=Math.hypot(vehicle.x-pose.x,vehicle.y-pose.y);
    if(distance>closest||Math.abs(normalizeAngle(vehicle.heading-pose.heading))>.12)continue;
    closest=distance;remaining=distanceToEnd;onSegment=true;
  }
  const stop=routeIndex+1;
  if(!onSegment)return `对照场内车框，沿高亮线到 ${stop} 号点停稳。`;
  const stopMargin=routeGoal==='curb'?Math.min(.09,step.distance/4):.15;
  if(remaining>stopMargin)return `还需约 ${formatRouteDistance(remaining)}，到 ${stop} 号点停稳。`;
  if(!sim.canConfirm)return `接近 ${stop} 号点，松开踏板或刹车。`;
  if(routeGoal==='curb'&&routeIndex===routeSteps!.length-1)return '接近最后停点。停稳后回正，核对车头和车尾余量。';
  return routeIndex===routeSteps!.length-1?'接近最后停点，检查入位后可确认停车。':`接近 ${stop} 号点，停稳后可查看下一段。`;
}
function updateRouteFollow(vehicle: Vehicle, driveHeld: boolean) {
  if (!routeSteps || !routeFollowStart) return;
  let cue = routeFollowCue(vehicle, routeSteps[routeIndex], driveHeld);
  const moved = Math.hypot(vehicle.x - routeFollowStart.x, vehicle.y - routeFollowStart.y) > .004;
  if (cue.kind === 'reached' && moved && routeIndex < routeSteps.length - 1) {
    // Record a new start position for every selected step, including steps selected manually.
    routeIndex++;
    updateRoutePanel('', '', true);
    const next = routeSteps[routeIndex];
    routeSpeech.speak('step', `挂 ${next.gear} 挡，${routeTurnLabel(next.wheelDegrees)}。`);
    cue = routeFollowCue(vehicle, next, driveHeld);
  }
  if (cue.voice === 'release') routeSpeech.speak('release', '松开踏板。');
  if (cue.voice === 'replan') routeSpeech.speak('replan', '先停稳，再点重算。');
  const lastStop = cue.kind === 'reached' && routeIndex === routeSteps.length - 1;
  const finalHint = routeGoal === 'curb' ? '已到最后停点，回正后核对路沿余量。' : '已到入位停点，可继续「靠路沿一点」。';
  text('route-detail', lastStop ? finalHint : cue.message);
  el('route-detail').dataset.follow = cue.kind;
}
function captureFollowStop() {
  if (!routeFollowStart || !routeSteps || sim.vehicle.speed !== 0 || sim.phase === 'failed') return;
  sim.replay.captureRouteStop({ time: sim.elapsed, vehicle: sim.vehicle, lines: sim.lines }, routeSteps, routeIndex);
}
function requestParkingRoute(goal:RouteGoal=routeGoal, retryAsParking=false){
  if(!canDrive())return;
  if(!sim.canConfirm||inputs().drive){toast('先松开踏板或刹车停稳，再查看路线');return;}
  stopRouteSearch();routeOpen=true;routeGoal=goal;routeSteps=undefined;routeIndex=0;
  setView('top');
  updateRoutePanel(goal==='curb'?'正在计算贴边微调…':'正在计算停车路线…','从当前车身位置和朝向开始。');
  updateHUD();
  const from={...sim.vehicle};
  const unavailable=()=>{
    if(goal==='curb')updateRoutePanel('当前位置暂时没算出贴边路线','可以保留现在的停车位置，或观察前后余量，慢挪一点后重算。');
    else updateRoutePanel('当前位置暂时没算出路线','观察车身四周余量，慢挪一点，再停稳重算。');
    updateHUD();
  };
  try {
    const worker=new Worker(new URL('./parking-route-worker.ts',import.meta.url),{type:'module'});
    routeWorker=worker;
    worker.onmessage=(event:MessageEvent<RouteResult>)=>{
      if(routeWorker!==worker)return;
      stopRouteSearch();
      if(!nearRoutePose(sim.vehicle,from,.12,.05)) {
        updateRoutePanel('车身位置已变化','停稳后点“重算”，从现在的位置重新规划。');
      } else if(event.data.status==='unavailable') {
        unavailable();
        return;
      } else if(event.data.status==='outside') {
        if (retryAsParking && goal === 'curb') {
          requestParkingRoute('parking');
          return;
        }
        updateRoutePanel('先把车身完整停入侧方车位','可先用“入位路线”。停稳入位后再选择“靠路沿一点”。');
      } else if(event.data.status==='already') {
        updateRoutePanel(goal==='curb'?'车身已平行并贴近路沿':'车身已停正并完整入位','满意后可以点“停车完毕”查看结果。');
      } else if(event.data.status==='route') {
        routeSteps=event.data.steps;
        updateRoutePanel();
      }
      updateHUD();
    };
    worker.onerror=()=>{
      if(routeWorker!==worker)return;
      stopRouteSearch();
      unavailable();
    };
    worker.postMessage({vehicle:from,scenario:current,goal} satisfies RouteRequest);
    el('stage').focus({preventScroll:true});
  } catch {
    stopRouteSearch();
    unavailable();
  }
}
function selectRouteStep(offset:number){
  if(!routeSteps)return;
  routeIndex=Math.max(0,Math.min(routeSteps.length-1,routeIndex+offset));
  updateRoutePanel();updateHUD();
  el('stage').focus({preventScroll:true});
}
function showError(){clearInputs();if(screen==='practice')sim.pause();visible('error-overlay',true);}
try {renderer=new ParkingRenderer(el('world'),showError);renderer.setScenario(current,modelId);setView('outside');}
catch(error){console.error('3D scene initialization failed',error);showError();}
function start(id:Scenario['id'], curbExercise?: CurbExercise) {
  closeResult();clearInputs();current=scenarioForVehicle(id,modelId,nearbyCars,roadWidth,curbExercise);sim=new Simulation(current,modelId);screen='practice';
  el('workspace').dataset.screen=screen;visible('welcome',false);visible('practice-panel',true);visible('preview-caption',false);visible('preview-tag',false);
  const exerciseTitle=current.curbExercise ? current.title : `${parkingSideLabel[current.side]}${current.title}`;
  el('workspace').dataset.project=current.project;
  visible('curb-readouts',current.project==='parallel');
  el('creep-toggle').setAttribute('aria-pressed',String(isCreeping()));
  updateRoadOptions();text('exercise-title',exerciseTitle);text('exercise-english',current.english);text('exercise-description',current.description);text('scene-label',`${exerciseTitle} · ${getVehicleSpec(modelId).name} · ${current.road!.width.toFixed(1)} m`);
  el('tips-list').innerHTML=current.tips.map(t=>`<li><strong>${t.title}</strong><p>${t.text}</p></li>`).join('');
  text('footer-note','拖动方向盘转向 · 按住踏板行驶 · 允许前进修正');
  renderer?.setScenario(current,modelId);setView(current.curbExercise ? 'top' : preferredView);updateHUD();el('stage').focus({preventScroll:true});
}
function home(){
  closeResult();clearInputs();screen='home';el('workspace').dataset.screen=screen;visible('welcome',true);visible('practice-panel',false);visible('preview-caption',true);visible('preview-tag',true);visible('overlay',false);
  previewParkingSide('outside');text('footer-note','选择车位方向与练习项目');updateRoadOptions();
}
function previewParkingSide(view:ViewMode){
  current=scenarioForVehicle(`parallel-${parkingSide}`,modelId,nearbyCars,roadWidth);
  sim=new Simulation(current,modelId);
  renderer?.setScenario(current,modelId);
  setView(view);
  text('scene-label',`${parkingSideLabel[parkingSide]}侧方停车 · ${getVehicleSpec(modelId).name} 预览`);
}
function selectParkingSide(side:ParkingSide){
  if(screen!=='home'||side===parkingSide)return;
  parkingSide=side;
  el('workspace').dataset.parkingSide=side;
  document.querySelectorAll<HTMLButtonElement>('button[data-parking-side]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset.parkingSide===side));
  });
  previewParkingSide(renderer?.view??'outside');
}
function reset(){closeResult();clearInputs();sim.reset();updateHUD();el('stage').focus({preventScroll:true});}
function pause(){if(screen!=='practice')return;if(reviewMode==='replay'){setReplayPlaying(false);return;}clearInputs();sim.pause();updateHUD();}
function resume(){clearInputs();sim.resume();updateHUD();el('stage').focus({preventScroll:true});}
function gear(value: 'D' | 'R') {
  stopRouteDemo();
  const wasMoving = sim.vehicle.speed !== 0;
  if (!sim.setGear(value)) toast('请先停车，再切换挡位');
  else {
    if (wasMoving) captureFollowStop();
    toast(`已切换${value==='R'?'倒车':'前进'}挡，请重新按住行驶踏板`);
  }
  updateHUD();
}
function action(name:string){
  if(name==='home')home();else if(name==='reset')reset();else if(name==='pause')pause();else if(name==='resume')resume();
  else if(name==='center'){requestCenter();el('stage').focus({preventScroll:true});}
  else if(name==='creep'&&canDrive()){
    if(current.curbExercise)curbCreepEnabled=!curbCreepEnabled;else creepEnabled=!creepEnabled;
    el('creep-toggle').setAttribute('aria-pressed',String(isCreeping()));
    el('stage').focus({preventScroll:true});
  }
  else if(name==='guides')toggleGuides();
  else if(name==='route'){if(routeOpen){closeParkingRoute();updateHUD();el('stage').focus({preventScroll:true});}else requestParkingRoute(current.curbExercise ? 'curb' : routeGoal);}
  else if(name==='route-replan')requestParkingRoute(routeGoal,!!routeFollowStart);
  else if(name==='route-parking')requestParkingRoute('parking');
  else if(name==='route-curb')requestParkingRoute('curb');
  else if(name==='route-prev')selectRouteStep(-1);
  else if(name==='route-next')selectRouteStep(1);
  else if(name==='route-demo')toggleRouteDemo();
  else if(name==='route-follow')toggleRouteFollow();
  else if(name==='route-voice')toggleRouteVoice();
  else if(name==='inspect')inspectResult();
  else if(name==='replay')openReplay();
  else if(name==='toggle-replay')toggleReplay();
  else if(name==='show-result'){if(sim.result)showResult(sim.result);}
  else if(name==='finish'){
    const wasMoving = sim.vehicle.speed !== 0;
    if(sim.confirmParking()){
      if(wasMoving)captureFollowStop();
      clearInputs();updateHUD();
    }else toast('请先停稳，再确认停车');
  }
  else if(name==='sound'){proximityAudio.setEnabled(!proximityAudio.enabled);if(proximityAudio.enabled)void proximityAudio.unlock().then(updateAudioUI);updateAudioUI();}
  else if(name==='audition'){if(!proximityAudio.enabled){text('audio-message','请先打开提示音');return;}void proximityAudio.audition().then(()=>{updateAudioUI();text('audio-message',proximityAudio.state==='running'?'已播放两声提示音':'当前浏览器无法播放提示音');});}
  else if(name==='help'){pause();el<HTMLDialogElement>('help-dialog').showModal();}
  else if(name==='close-help')el<HTMLDialogElement>('help-dialog').close();
  else if(name==='tips'){const list=el('tips-list');list.classList.toggle('hidden');const button=document.querySelector<HTMLButtonElement>('[data-action="tips"]')!;button.textContent=list.classList.contains('hidden')?'展开':'收起';button.setAttribute('aria-expanded',String(!list.classList.contains('hidden')));}
  else if(name==='retry')window.location.reload();
}
document.addEventListener('click',event=>{
  const target=(event.target as HTMLElement).closest<HTMLButtonElement>('button');if(!target)return;
  const project=scenarios[target.dataset.start as keyof typeof scenarios]?.project;
  const curbExercise=target.dataset.curbExercise as CurbExercise|undefined;
  if(curbExercise){
    void proximityAudio.unlock().then(updateAudioUI);
    start(`parallel-${parkingSide}`,curbExercise);
  }
  else if(project){
    void proximityAudio.unlock().then(updateAudioUI);
    start(`${project}-${parkingSide}`);
  }
  else if(target.dataset.parkingSide)selectParkingSide(target.dataset.parkingSide as ParkingSide);
  else if(target.dataset.view){setView(target.dataset.view as ViewMode);if(screen==='practice')el('stage').focus({preventScroll:true});}
  else if(target.dataset.gear){gear(target.dataset.gear as 'D'|'R');el('stage').focus({preventScroll:true});}
  else if(target.dataset.traffic){const enabled=target.dataset.traffic==='on';if(enabled!==nearbyCars){nearbyCars=enabled;document.querySelectorAll<HTMLButtonElement>('[data-traffic]').forEach(b=>{const selected=(b.dataset.traffic==='on')===enabled;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected));});if(screen==='practice'){start(current.id,current.curbExercise);toast(`已切换${enabled?'有车':'无车'}，本次练习重新开始`);}else home();}}
  else if(target.dataset.steering)setPreset(Number(target.dataset.steering));
  else if(target.dataset.action)action(target.dataset.action);
});
document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(button=>{
  const hold=button.dataset.hold as HoldAction;
  const startTurning=()=>{if(hold==='left'||hold==='right'){centerRequested=false;steeringTarget=undefined;}};
  const release=(event:PointerEvent)=>{pointers.delete(event.pointerId);button.classList.remove('is-held');};
  button.addEventListener('pointerdown',event=>{
    if(!canDrive()||(event.pointerType==='mouse'&&event.button!==0))return;
    event.preventDefault();void proximityAudio.unlock().then(updateAudioUI);button.setPointerCapture(event.pointerId);pointers.set(event.pointerId,hold);button.classList.add('is-held');startTurning();el('stage').focus({preventScroll:true});
  });
  button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
  button.addEventListener('pointermove',event=>{const r=button.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)release(event);});
  button.addEventListener('contextmenu',event=>event.preventDefault());
  button.addEventListener('keydown',event=>{if(!['Space','Enter'].includes(event.code))return;event.preventDefault();if(!canDrive()||event.repeat)return;void proximityAudio.unlock().then(updateAudioUI);buttonKeys.add(hold);button.classList.add('is-held');startTurning();});
  button.addEventListener('keyup',event=>{if(['Space','Enter'].includes(event.code)){event.preventDefault();buttonKeys.delete(hold);button.classList.remove('is-held');}});
  button.addEventListener('blur',()=>{buttonKeys.delete(hold);button.classList.remove('is-held');});
});
const wheel=el('steering-wheel');
const pointerAngle=(event:PointerEvent)=>{const r=wheel.getBoundingClientRect();return Math.atan2(event.clientY-r.top-r.height/2,event.clientX-r.left-r.width/2);};
wheel.addEventListener('pointerdown',event=>{if(!canDrive()||wheelDrag||(event.pointerType==='mouse'&&event.button!==0))return;event.preventDefault();wheel.setPointerCapture(event.pointerId);centerRequested=false;steeringTarget=sim.vehicle.steering;wheelDrag={pointerId:event.pointerId,angle:pointerAngle(event),steering:sim.vehicle.steering};wheel.classList.add('is-dragging');wheel.focus({preventScroll:true});});
wheel.addEventListener('pointermove',event=>{if(!wheelDrag||wheelDrag.pointerId!==event.pointerId)return;const angle=pointerAngle(event),delta=normalizeAngle(angle-wheelDrag.angle);steeringTarget=Math.max(-CAR.maxSteering,Math.min(CAR.maxSteering,wheelDrag.steering-wheelToSteering(delta*180/Math.PI)));wheelDrag.angle=angle;wheelDrag.steering=steeringTarget;});
const releaseWheel=(event:PointerEvent)=>{if(wheelDrag?.pointerId===event.pointerId){wheelDrag=undefined;wheel.classList.remove('is-dragging');}};
wheel.addEventListener('pointerup',releaseWheel);wheel.addEventListener('pointercancel',releaseWheel);wheel.addEventListener('lostpointercapture',releaseWheel);
wheel.addEventListener('contextmenu',event=>event.preventDefault());
wheel.addEventListener('keydown',event=>{if(event.key==='Home'){event.preventDefault();requestCenter();}});
const drivingKeys=new Set(['KeyW','KeyA','KeyD','ArrowUp','ArrowLeft','ArrowRight','Space']);
document.addEventListener('keydown',event=>{
  if(screen!=='practice'||el<HTMLDialogElement>('help-dialog').open||el<HTMLDialogElement>('result-dialog').open)return;
  if(event.code==='Escape'&&reviewMode!=='off'&&sim.result){event.preventDefault();showResult(sim.result);return;}
  if((event.target as HTMLElement).closest('button,input,textarea,select'))return;
  if(drivingKeys.has(event.code)||['KeyC','KeyV','KeyG','KeyT','Digit1','Digit2','Escape'].includes(event.code))event.preventDefault();else return;
  if(event.repeat)return;
  void proximityAudio.unlock().then(updateAudioUI);
  if(event.code==='Escape'){sim.phase==='paused'?resume():pause();return;}
  if(event.code==='KeyV'){setView(renderer?.view==='top'?'outside':'top');return;}
  if(event.code==='KeyG'){toggleGuides();return;}
  if(event.code==='KeyT'){reset();return;}
  if(!canDrive())return;
  if(event.code==='Digit1'){gear('D');return;}if(event.code==='Digit2'){gear('R');return;}
  if(event.code==='KeyC')requestCenter();
  else{keys.add(event.code);if(['KeyA','KeyD','ArrowLeft','ArrowRight'].includes(event.code)){centerRequested=false;steeringTarget=undefined;}}
});
document.addEventListener('keyup',event=>keys.delete(event.code));
window.addEventListener('blur',()=>{proximityAudio.stop();if(screen==='practice')pause();else clearInputs();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){proximityAudio.stop();pause();}});
el<HTMLSelectElement>('vehicle-select').addEventListener('change',event=>{
  const value=(event.target as HTMLSelectElement).value;if(value!=='suv'&&value!=='sedan')return;
  modelId=value;const spec=getVehicleSpec(modelId);
  text('vehicle-description',`${spec.name} · 长 ${spec.length.toFixed(2)} m · 宽 ${spec.width.toFixed(2)} m · 轴距 ${spec.wheelbase.toFixed(2)} m`);
  if(screen==='practice'){start(current.id,current.curbExercise);toast(`已切换${spec.name}，本次练习重新开始`);}else home();
});
function updateAudioUI(){
  const button=el<HTMLButtonElement>('sound-toggle'),available=proximityAudio.state!=='unavailable';
  button.setAttribute('aria-pressed',String(proximityAudio.enabled&&available));button.classList.toggle('muted',!proximityAudio.enabled||!available);
  button.title=available?`接近障碍提示音：${proximityAudio.enabled?'开启':'静音'}`:'当前浏览器不支持提示音';
  button.dataset.audioState=proximityAudio.state;button.dataset.beepCount=String(proximityAudio.beepCount);
  text('sound-label',!available?'声音不可用':proximityAudio.enabled?'提示音开':'已静音');
}
updateAudioUI();
function updateRoadOptions(){
  for(const option of el<HTMLSelectElement>('road-select').options){const preset=ROAD_WIDTHS[option.value as RoadWidthId];option.textContent=`${preset.name} · ${(current.project==='parallel'?preset.parallel:preset.reverse).toFixed(1)} m`;}
}
el<HTMLSelectElement>('road-select').addEventListener('change',event=>{
  const value=(event.target as HTMLSelectElement).value;if(value!=='wide'&&value!=='standard'&&value!=='narrow')return;
  roadWidth=value;if(screen==='practice'){start(current.id,current.curbExercise);toast(`已切换${ROAD_WIDTHS[roadWidth].name}道路，本次练习重新开始`);}else home();
});
function obstacleName(id:string|undefined){return current.obstacles.find(o=>o.id===id)?.kind==='car'?'邻车':'路沿或场地边界';}
function setReviewMode(mode:ReviewMode){
  if(reviewMode==='replay'){
    renderer?.setReplayTrail([]);
    setReplayStop();
  }
  reviewMode=mode;
  el('workspace').dataset.review=mode==='off'?'off':'on';
  el('workspace').dataset.replay=mode==='replay'?'on':'off';
  visible('review-panel',mode==='scene');
  visible('replay-panel',mode==='replay');
  renderer?.setReview(mode!=='off');
  setReplayPlaying(false);
}
function setReplayPlaying(playing:boolean){
  replayPlaying=playing;
  el('replay-play').innerHTML=playing?`${icons.pause}暂停`:replayTime>=sim.replay.duration?`${icons.reset}重播`:`${icons.play}播放`;
}
function setReplayStop(stop?: ReplayRouteStop) {
  if (replayStop === stop) return;
  replayStop = stop;
  renderer?.setReplayStop(stop?.target);
}
function routeStopLabel(stop: ReplayRouteStop) {
  const multipleRoutes = (sim.replay.routeStops.at(-1)?.routeNumber ?? 0) > 1;
  return `${multipleRoutes ? `路线 ${stop.routeNumber} · ` : ''}第 ${stop.stepNumber} 段`;
}
function routeStopSummary(stop: ReplayRouteStop) {
  const actual = sim.replay.at(stop.time)?.vehicle;
  if (!actual) return '';
  const { along, lateral, angle } = routeStopOffset(actual, stop.target);
  const alongCm = Math.round(Math.abs(along) * 100);
  const sideCm = Math.round(lateral * 100);
  const offsets = [];
  if (alongCm) offsets.push(`${along < 0 ? '停早' : '过停点'} ${alongCm} cm`);
  if (sideCm) offsets.push(`横偏 ${sideCm} cm`);
  if (!offsets.length) offsets.push('停点对齐');
  offsets.push(`方向偏差 ${(angle * 180 / Math.PI).toFixed(1)}°`);
  return offsets.join(' · ');
}
function renderRouteReview() {
  const stops = sim.replay.routeStops;
  const rows = stops.map(stop => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const label = document.createElement('strong');
    label.textContent = routeStopLabel(stop);
    const offset = document.createElement('span');
    offset.className = 'route-stop-offset';
    offset.textContent = routeStopSummary(stop);
    const time = document.createElement('span');
    time.className = 'route-stop-time';
    time.innerHTML = `${formatReplayTime(stop.time)}${icons.right}`;
    button.append(label, offset, time);
    button.addEventListener('click', () => openReplay(stop));
    row.append(button);
    return row;
  });
  el('result-route-stops').replaceChildren(...rows);
  visible('result-route-review', rows.length > 0);
}
function seekReplay(time:number, stop?: ReplayRouteStop){
  replayTime=Math.max(0,Math.min(time,sim.replay.duration));
  setReplayStop(stop);
  setReplayPlaying(false);
  drawReplay();
}
function toggleReplay(){
  if(reviewMode!=='replay')return;
  if(!replayPlaying){
    setReplayStop();
    if(replayTime>=sim.replay.duration)replayTime=0;
  }
  setReplayPlaying(!replayPlaying);
}
function openReplay(start?: ReplayRouteStop){
  if(!sim.result||sim.replay.duration<=0)return;
  clearInputs();el<HTMLDialogElement>('result-dialog').close();
  setReviewMode('replay');setView('top');renderer?.setReplayTrail(sim.replay.samples);
  const progress=el<HTMLInputElement>('replay-progress');
  progress.max=String(sim.replay.duration);
  const ticks:HTMLElement[]=[], jumps:HTMLButtonElement[]=[];
  const events = [
    ...sim.replay.marks.map(event => ({ ...event, label: event.kind === 'collision' ? '碰撞' : '越线' })),
    ...sim.replay.routeStops.map(stop => ({ time: stop.time, kind: 'stop', label: routeStopLabel(stop), stop })),
  ].sort((a, b) => a.time - b.time);
  for(const event of events){
    const stop = 'stop' in event ? event.stop : undefined;
    const tick=document.createElement('i');
    tick.dataset.kind=event.kind;
    tick.style.left=`${100*event.time/sim.replay.duration}%`;
    ticks.push(tick);
    const jump=document.createElement('button');
    jump.type='button';
    jump.dataset.kind=event.kind;
    jump.textContent=`${formatReplayTime(event.time)} ${event.label}`;
    jump.setAttribute('aria-label',`跳到 ${formatReplayTime(event.time)} 的${event.label}`);
    jump.addEventListener('click',()=>seekReplay(event.time, stop));
    jumps.push(jump);
  }
  el('replay-ticks').replaceChildren(...ticks);
  el('replay-events').replaceChildren(...jumps);
  visible('replay-events',jumps.length>0);
  seekReplay(start?.time ?? 0, start);
  el('replay-play').focus({preventScroll:true});
}
el<HTMLInputElement>('replay-progress').addEventListener('input',event=>seekReplay((event.target as HTMLInputElement).valueAsNumber));
el<HTMLInputElement>('replay-progress').addEventListener('pointerdown',()=>setReplayPlaying(false));
function drawReplay(){
  const snapshot=sim.replay.at(replayTime);
  if(!snapshot)return;
  const {vehicle,lines,collision}=snapshot;
  const progress=el<HTMLInputElement>('replay-progress');
  progress.value=String(replayTime);
  const time=`${formatReplayTime(replayTime)} / ${formatReplayTime(sim.replay.duration)}`;
  text('replay-time',time);
  progress.setAttribute('aria-valuetext',time);
  const steering=describeSteering(vehicle.steering).split(' · ')[0];
  text('replay-vehicle',`${vehicle.gear} · ${steering} · ${(Math.abs(vehicle.speed)*3.6).toFixed(1)} km/h`);
  let notice = '青色线为本次行驶轨迹';
  if (replayStop) notice = `${routeStopLabel(replayStop)} · ${routeStopSummary(replayStop)} · 白色虚线为参考停点`;
  if (lines.size) notice = replayStop ? `车身越线 · ${notice}` : '车身越线';
  if (collision) notice = `${collision.part}碰撞 · 接触${obstacleName(collision.obstacleId)}`;
  text('replay-notice',notice);
  el('replay-notice').dataset.kind=collision?'collision':lines.size?'crossing':'trail';
  renderer?.highlightObstacle(collision?.obstacleId??'');
  renderer?.render(vehicle,{
    inside:isInside(carRect(vehicle),current.target),
    angleError:Math.abs(normalizeAngle(vehicle.heading-current.target.heading)),
    collision,collisionVisible:!!collision,lines,
  });
}
function inspectResult(){
  if(!sim.result)return;clearInputs();el<HTMLDialogElement>('result-dialog').close();setReviewMode('scene');setView('top');
  text('review-title',sim.collision?`${sim.collision.part}碰撞现场`:'本次停车现场');
  const curbResult = current.curbExercise && assessCurbPractice(carRect(sim.vehicle), current);
  const outcome = curbResult ? (sim.collision ? '碰撞结束' : curbResult.met ? '贴边达标' : '贴边未达标') : `${sim.result.score} 分`;
  text('review-summary',`${parkingSideLabel[current.side]}${current.title} · ${outcome} · ${formatTime(sim.elapsed)} · ${ROAD_WIDTHS[roadWidth].name} ${current.road!.width.toFixed(1)} m${sim.collision?` · 接触${obstacleName(sim.collision.obstacleId)}`:''}`);
  const distances=sim.clearances;
  for(const key of ['front','rear','left','right'] as const){
    const value=distances[key],node=el(`clearance-${key}`);node.dataset.outside=String(value<-.005);
    text(`clearance-${key}`,!Number.isFinite(value)?'无障碍':value<-.005?`超出 ${Math.round(-value*100)} cm`:`${Math.max(0,Math.round(value*100))} cm`);
  }
  updateHUD();el('stage').focus({preventScroll:true});
}
function closeResult(){closeParkingRoute();el<HTMLDialogElement>('result-dialog').close();presentedResult=undefined;setReviewMode('off');}
el<HTMLDialogElement>('result-dialog').addEventListener('cancel',event=>event.preventDefault());
function showResult(result:ParkingAssessment){
  closeParkingRoute();
  setReviewMode('off');
  visible('result-replay',sim.replay.duration>0);
  presentedResult=result;const failed=result.reason==='collision';
  const exercise = current.curbExercise;
  const curb = exercise && assessCurbPractice(carRect(sim.vehicle), current);
  const qualified = curb ? curb.met : result.qualified;
  text('result-title',failed?'发生碰撞，练习结束':curb?(qualified?'贴边达标':'还差一点，继续练习'):qualified?'这一把，停好了。':'停车已提交，再看一眼。');
  text('result-eyebrow',failed?'TRY AGAIN':'PARKING REVIEW');
  text('result-mode',`${parkingSideLabel[current.side]} · ${getVehicleSpec(modelId).name} · ${nearbyCars?'有车':'无车'} · ${ROAD_WIDTHS[roadWidth].name}`);
  text('result-score',String(result.score));text('result-grade',failed?'碰撞结束':!result.qualified?'还需练习':result.score>=90?'停得漂亮':result.score>=75?'稳稳入位':'已入位');
  visible('result-score-total',!curb);
  el('score-items').innerHTML=failed||curb?'':result.items.map(item=>`<div class="score-item"><span>${item.label}</span><div class="score-track"><i style="width:${item.points/item.maximum*100}%"></i></div><strong>${item.points}<small> / ${item.maximum}</small></strong></div>`).join('');
  if (curb && exercise) {
    text('result-caption',failed?`${sim.collision?.part||'车身'}接触${obstacleName(sim.collision?.obstacleId)}。`:curbExercises[exercise].label);
    text('result-position',`车头距路沿 ${formatClearance(curb.front)} · 车尾距路沿 ${formatClearance(curb.rear)} · 方向偏差 ${curb.angle.toFixed(1)}°`);
    text('result-rule',`整车入位，前后距路沿各 ${curbGoalRange}，方向偏差不超过 ${CURB_PRACTICE_GOAL.maxAngle}°。`);
  } else {
    text('result-caption',failed?`车辆已停止，本次记 0 分。${sim.collision?.part||'车身'}接触${obstacleName(sim.collision?.obstacleId)}，可查看现场。`:result.qualified?'已按你确认时的停车位置评分。每次调整，都在积累车感。':'本次停车未满足完整入位或方向要求，总分最高 59 分。');
    text('result-position',`车身入位 ${Math.round(result.coverage*100)}% · 方向偏差 ${result.angleDegrees.toFixed(1)}° · 横向偏移 ${Math.round(Math.abs(result.lateralOffset)*100)} cm`);
    text('result-rule',failed?'碰撞后无法继续本次练习，可重练或更换项目。':'停放位置按横向与前后居中程度评分；每次越线扣 2 分，操作规范最多扣 10 分。');
  }
  text('result-time',formatTime(sim.elapsed));text('result-collisions',String(sim.collisions));text('result-crossings',String(sim.crossings));
  const advice = parkingSuggestions(sim);
  visible('result-coaching',advice.length > 0);
  const suggestions = advice.map(suggestion => {
    const item = document.createElement('li');
    item.textContent = suggestion;
    return item;
  });
  el('result-coaching-list').replaceChildren(...suggestions);
  renderRouteReview();
  el('result-dialog').dataset.kind=failed?'danger':qualified?'success':'warning';
  el<HTMLDialogElement>('result-dialog').showModal();
}
function updateHUD(){
  if(screen!=='practice')return;
  const v=sim.vehicle,nearest=sim.nearest;
  const activeInputs=inputs();
  const [routeDistanceTolerance,routeAngleTolerance]=routeGoal==='curb'?[.18,.1]:[.38,.16];
  if(canDrive()&&!routeFollowStart&&routeSteps&&!routeSteps.some(step=>step.poses.some(pose=>nearRoutePose(v,pose,routeDistanceTolerance,routeAngleTolerance)))){
    routeSteps=undefined;
    updateRoutePanel('已偏离参考路线','停稳后点“重算”，用当前位置重新规划。');
  }
  if (routeDemo) {
    const { progress, step } = routeDemo;
    text('route-detail',progress < 1 ? `示范车已走 ${formatRouteDistance(step.distance * progress)} · 共 ${formatRouteDistance(step.distance)}` : '示范车已到停点，可以照着练。');
    delete el('route-detail').dataset.follow;
  } else if (routeFollowStart && routeSteps && canDrive()) {
    updateRouteFollow(v, activeInputs.drive);
  } else if (routeSteps) {
    text('route-detail', routeProgress(v, routeSteps[routeIndex]));
    delete el('route-detail').dataset.follow;
  }
  const curb = current.curbExercise && assessCurbPractice(carRect(v), current);
  const coaching = !curb && modeSelect.value === 'guided' && canDrive() && !routeSteps ? parkingCue(sim) : undefined;
  const curbCue = curb && canDrive() && !sim.lines.size && {
    kind: curb.met ? 'success' : 'neutral',
    title: curb.met ? '已达标，停稳后确认' : `前后各留 ${curbGoalRange}`,
    detail: curb.met ? '点“停车完毕”查看前后余量。' : `整车入位，方向偏差不超过 ${CURB_PRACTICE_GOAL.maxAngle}°。`,
  };
  const f = coaching ?? (curbCue || sim.feedback);
  el('workspace').dataset.coaching = String(!!coaching);
  visible('coach-step', !!coaching);
  if (coaching) text('coach-step', coaching.step ? `第 ${coaching.step} 步 / 4` : '调整提示');
  renderer?.highlightObstacle(sim.collision?.obstacleId||(nearest.distance<=.5?nearest.id:''));
  text('speed',(Math.abs(v.speed)*3.6).toFixed(1));text('gear-badge',v.gear);text('distance',Number.isFinite(nearest.distance)?`${Math.round(nearest.distance*100)} cm`:'—');
  text('angle',`${curb ? curb.angle.toFixed(1) : Math.round(sim.angleError*180/Math.PI)}°`);text('time',formatTime(sim.elapsed));text('collision-count',String(sim.collisions));text('crossing-count',String(sim.crossings));
  const segment = sim.travelSegment;
  text('travel-distance',segment ? `${segment.gear === 'R' ? '倒车' : '前进'} ${Math.round(segment.distance * 100)} cm` : '0 cm');
  if(current.project==='parallel'){
    const gaps=curb || curbClearances(carRect(v),current);
    for(const end of ['front','rear'] as const){
      const cm=Math.round(gaps[end]*100);
      text(`curb-${end}`,formatClearance(gaps[end]));
      el(`curb-${end}`).dataset.near=String(cm<=12);
    }
  }
  text('feedback-title',f.title);text('feedback-detail',f.detail);el('feedback').dataset.kind=f.kind;
  const percent=Math.round(v.steering/CAR.maxSteering*100);
  text('steering-label',describeSteering(v.steering));
  const wheelDegrees=steeringToWheel(v.steering);
  el('wheel-indicator').style.transform=`rotate(${-wheelDegrees}deg)`;text('drive-label',v.gear==='R'?'倒车':'前进');
  document.querySelectorAll<HTMLButtonElement>('[data-steering]').forEach(button=>{const active=Math.abs(wheelDegrees-Number(button.dataset.steering))<1;button.classList.toggle('selected',active);button.setAttribute('aria-pressed',String(active));});
  const collision=guidesEnabled&&!routeSteps?renderer?.guidePrediction?.collision:undefined;
  text('guide-status',routeSteps?'蓝线前进 · 绿线倒车':guidesEnabled?(collision?`预计${v.gear==='R'?'后退':'前进'} ${collision.distance.toFixed(1)} m 触碰障碍`:'黄线轮迹 · 虚线框为预测位置'):'辅助线关闭 · 拖动方向盘转向');
  el('guide-status').dataset.risk=String(!!collision);
  wheel.setAttribute('aria-valuenow',String(-percent));wheel.setAttribute('aria-valuetext',el('steering-label').textContent!);
  document.querySelectorAll<HTMLButtonElement>('[data-hold]').forEach(button=>{const pressed=activeInputs[button.dataset.hold as HoldAction];button.classList.toggle('is-held',pressed);button.setAttribute('aria-pressed',String(pressed));});
  document.querySelectorAll<HTMLButtonElement>('[data-gear]').forEach(button=>{button.classList.toggle('selected',button.dataset.gear===v.gear);button.setAttribute('aria-pressed',String(button.dataset.gear===v.gear));});
  const paused=sim.phase==='paused',ended=sim.phase==='completed'||sim.phase==='failed';visible('overlay',paused);visible('pause-card',paused);
  document.querySelectorAll<HTMLButtonElement>('.control-deck button').forEach(button=>button.disabled=paused||ended);
  el<HTMLButtonElement>('finish-button').disabled=!sim.canConfirm;
  el<HTMLButtonElement>('route-toggle').disabled=ended||paused;
  guideDistanceSelect.disabled=!guidesEnabled||!!routeSteps||reviewMode!=='off'||ended||paused;
  visible('route-prev',!!routeSteps&&routeSteps.length>1);
  visible('route-next',!!routeSteps&&routeSteps.length>1);
  el<HTMLButtonElement>('route-prev').disabled=!canDrive()||routeIndex===0;
  el<HTMLButtonElement>('route-next').disabled=!canDrive()||routeIndex>=(routeSteps?.length??0)-1;
  el<HTMLButtonElement>('route-replan').disabled=!canDrive()||!!routeWorker;
  text('route-demo',routeDemo ? (routeDemo.progress < 1 ? '停止演示' : '重播演示') : '演示这一步');
  el<HTMLButtonElement>('route-demo').disabled=!canDrive()||v.speed!==0||activeInputs.drive;
  updateRouteVoiceButton();
  document.querySelector<HTMLButtonElement>('[data-action="pause"]')!.disabled=ended;
  document.querySelector<HTMLButtonElement>('[data-action="guides"]')!.disabled=reviewMode!=='off';
  text('finish-hint',paused?'继续练习后可确认停车':ended?'本次练习已结束':sim.canConfirm?'可继续调整，满意后点击“停车完毕”。':'请松开行驶踏板或刹车停稳后提交。');
  wheel.setAttribute('aria-disabled',String(paused||ended));wheel.tabIndex=paused||ended?-1:0;
  if(ended&&sim.result&&sim.result!==presentedResult){clearInputs();showResult(sim.result);}

}
function frame(now:number){
  const dt=Math.max(0,Math.min((now-(last||now))/1000,.1));last=now;
  if (routeDemo) {
    const { drive, brake, left, right } = inputs();
    if (drive || brake || left || right || wheelDrag) stopRouteDemo();
  }
  if (routeDemo && routeDemo.progress < 1) {
    accumulator = 0;
    const { step, duration } = routeDemo;
    routeDemo.progress = Math.min(1, routeDemo.progress + dt / duration);
    const pose = routeDemo.progress < 1
      ? predictVehicle(step.poses[0], step.distance * routeDemo.progress)
      : step.poses.at(-1);
    renderer?.setRouteDemo(pose);
  } else if(canDrive()){
    accumulator=Math.min(accumulator+dt,STEP*5);
    while(accumulator>=STEP){
      const wasMoving = sim.vehicle.speed !== 0;
      sim.step(inputs());
      if (wasMoving && sim.vehicle.speed === 0) captureFollowStop();
      if(Math.abs(sim.vehicle.steering)<1e-8)centerRequested=false;
      accumulator-=STEP;
    }
  }else accumulator=0;
  proximityAudio.update(sim.nearest.distance,screen==='practice'&&!document.hidden&&sim.phase==='running'&&(Math.abs(sim.vehicle.speed)>.02||sim.collisionVisible));
  if(reviewMode==='replay'){
    if(replayPlaying){
      replayTime=Math.min(sim.replay.duration,replayTime+dt);
      if(replayTime===sim.replay.duration)setReplayPlaying(false);
    }
    drawReplay();
  }else renderer?.render(sim.vehicle,screen==='practice'?sim:undefined);
  if(now-lastHUD>100){lastHUD=now;if(reviewMode!=='replay')updateHUD();updateAudioUI();}
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
// Development-only diagnostic access supports repeatable interaction checks; it is absent from production builds.
if(import.meta.env.DEV) Object.assign(window,{parkingDebug:{get simulation(){return sim;},get screen(){return screen;},get view(){return renderer?.view;},scenarios,start}});
