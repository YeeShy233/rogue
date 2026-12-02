/*!
 * audio.js —— MARVEL ROGUE 纯合成音效引擎
 * ---------------------------------------------------------------
 * 全部音色由 WebAudio 实时合成，不加载任何音频素材、无第三方依赖。
 *
 * 用法（普通 <script src="audio.js"> 引入，不是 ES module）：
 *   SFX.init();                      // 第一次用户点击 / 按键时调用
 *   SFX.play('hit', { vol: 0.8 });   // vol 0~1，默认 1
 *   SFX.setMuted(true);              // 静音开关
 *   SFX.isMuted();                   // => true / false
 *
 * 音名：hit crit kill hurt pickup levelup boss stage spit
 * ---------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var AC = global.AudioContext || global.webkitAudioContext;

  /* ================= 全局状态 ================= */
  var ctx = null;        // AudioContext，懒创建
  var master = null;     // 总音量
  var limiter = null;    // 限幅器：多音叠加时不爆掉
  var noiseBuf = null;   // 预生成的白噪声缓冲（所有噪声类音色共用）
  var muted = false;
  var bound = false;     // 是否已挂上解锁监听
  var voices = 0;        // 当前正在发声的音效数量（合唱上限）
  var lastAt = Object.create(null); // 每个音名上次播放的 ctx 时间

  var MASTER_VOL = 0.5;   /* 默认别一进游戏就炸耳；静音状态由 game.js 存 localStorage */
  var vol = 1;            /* 用户音量 0~1，乘在 MASTER_VOL 上（1 = 跟以前一样响） */
  var MAX_VOICES = 20;   // 同时最多响 20 个音，割草时不会糊成噪音墙

  /* 同名音效的最小间隔（秒）：一帧里十几个怪物同时被打中时做节流 */
  var GAP = {
    hit: 0.035, crit: 0.055, kill: 0.05, hurt: 0.09,
    pickup: 0.03, levelup: 0.25, boss: 0.6, stage: 0.3, spit: 0.05
  };

  /* ================= 基础设施 ================= */

  /** 生成一段白噪声缓冲 */
  function makeNoise(seconds) {
    var len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    var buf = ctx.createBuffer(1, len, ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  /** 创建（或复用）AudioContext 与主输出链：master -> limiter -> destination */
  function ensure() {
    if (ctx) return ctx;
    if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch (e) {
      try { ctx = new AC(); } catch (e2) { ctx = null; return null; }
    }

    master = ctx.createGain();
    master.gain.value = muted ? 0 : MASTER_VOL * vol;

    // 限幅器缺失也不能哑掉：建不出来就直接挂到输出
    try {
      limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;   // 超过 -8dB 开始压
      limiter.knee.value = 4;
      limiter.ratio.value = 12;       // 强压缩当限幅用
      limiter.attack.value = 0.003;
      limiter.release.value = 0.12;
      master.connect(limiter);
      limiter.connect(ctx.destination);
    } catch (e) {
      limiter = null;
      try { master.connect(ctx.destination); } catch (e2) {}
    }

    noiseBuf = makeNoise(1.2);
    return ctx;
  }

  /** 尝试恢复上下文；永远吞掉 Promise 拒绝 */
  function resumeQuietly() {
    if (!ctx) return;
    if (ctx.state === 'running') return;
    try {
      var p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    } catch (e) { /* 忽略：未解锁时 resume 可能被拒 */ }
  }

  /** 全局手势解锁：一次成功即摘掉监听 */
  function onGesture() {
    resumeQuietly();
    if (ctx && ctx.state === 'running') unbindUnlock();
  }

  function bindUnlock() {
    if (bound) return;
    bound = true;
    var opt = { passive: true };
    global.addEventListener('pointerdown', onGesture, opt);
    global.addEventListener('mousedown', onGesture, opt);
    global.addEventListener('touchstart', onGesture, opt);
    global.addEventListener('keydown', onGesture, opt);
  }

  function unbindUnlock() {
    if (!bound) return;
    bound = false;
    global.removeEventListener('pointerdown', onGesture);
    global.removeEventListener('mousedown', onGesture);
    global.removeEventListener('touchstart', onGesture);
    global.removeEventListener('keydown', onGesture);
  }

  /**
   * 一个音效的“总线”：所有节点挂到 out 上，统一接到 master。
   * t 是起音时间：登记音源时立刻 start(t)，done(结束时间) 再统一 stop + 断开。
   */
  function startSound(t) {
    var out = ctx.createGain();
    out.gain.value = 1;      // 后续由调用方按 vol 赋值
    out.connect(master);

    var nodes = [];
    return {
      out: out,
      /** 登记一个节点：音源顺带启动，返回它方便链式连接 */
      add: function (n) {
        nodes.push(n);
        if (n.start) { try { n.start(t); } catch (e) {} }
        return n;
      },
      /** 收尾：定时停止 + 断开 */
      done: function (endT) {
        var i;
        for (i = 0; i < nodes.length; i++) {
          var n = nodes[i];
          if (n.stop) { try { n.stop(endT); } catch (e) {} }
        }
        var ms = Math.max(0, (endT - ctx.currentTime) * 1000) + 100;
        setTimeout(function () {
          for (var k = 0; k < nodes.length; k++) {
            try { nodes[k].disconnect(); } catch (e) {}
          }
          try { out.disconnect(); } catch (e) {}
          nodes.length = 0;
          if (voices > 0) voices--;
        }, ms);
      }
    };
  }

  /** 快捷：噪声源 */
  function noiseSrc() {
    var s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    return s;
  }

  /** 快捷：振荡器（频率与起音都对齐到 t，避免和包络错位） */
  function osc(type, freq, t) {
    var o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    return o;
  }

  /**
   * 快捷：包络增益（攻击 + 指数衰减），返回节点。
   * 注意：先在 0 时刻钉一个静音值，否则「音源已经响、包络尚未开始」的那段时间
   * 会沿用 GainNode 默认的 1.0，直接满幅漏出来（叠加型音色尤其明显）。
   */
  function envGain(t, peak, attack, decay) {
    var g = ctx.createGain();
    g.gain.value = 0.0001;
    g.gain.setValueAtTime(0.0001, 0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
    return g;
  }

  /* ================= 各音色 ================= */

  /** hit：普通命中，短促“啪” —— 带通噪声 + 一点下坠的木质 body */
  function sHit(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var n = s.add(noiseSrc());
    var bp = s.add(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400 + Math.random() * 900, t); // 每下音高略有差异，不呆板
    bp.Q.value = 0.9;
    var ng = s.add(envGain(t, 0.5, 0.003, 0.055));
    n.connect(bp); bp.connect(ng); ng.connect(s.out);

    var o = s.add(osc('triangle', 250, t));
    o.frequency.exponentialRampToValueAtTime(95, t + 0.07);
    var og = s.add(envGain(t, 0.26, 0.004, 0.075));
    o.connect(og); og.connect(s.out);

    s.done(t + 0.13);
  }

  /** crit：暴击，更亮更尖 —— 金属上滑双音 + 高频碎裂噪声 */
  function sCrit(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(6800, t);

    // 上方一道凌厉的“铮”
    var o1 = s.add(osc('square', 1080, t));
    o1.frequency.exponentialRampToValueAtTime(2050, t + 0.07);
    var g1 = s.add(envGain(t, 0.15, 0.003, 0.1));

    // 五度泛音，让音色更“亮”
    var o2 = s.add(osc('triangle', 1620, t));
    o2.frequency.exponentialRampToValueAtTime(3070, t + 0.07);
    var g2 = s.add(envGain(t, 0.12, 0.003, 0.09));

    o1.connect(g1); g1.connect(lp);
    o2.connect(g2); g2.connect(lp);
    lp.connect(s.out);

    // 高频碎裂
    var n = s.add(noiseSrc());
    var hp = s.add(ctx.createBiquadFilter());
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(4200, t);
    var ng = s.add(envGain(t, 0.2, 0.002, 0.05));
    n.connect(hp); hp.connect(ng); ng.connect(s.out);

    s.done(t + 0.2);
  }

  /** kill：怪物死亡，短噪音爆开 —— 低通扫频的“噗” + 低频闷击 */
  function sKill(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var n = s.add(noiseSrc());
    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2200, t);
    lp.frequency.exponentialRampToValueAtTime(190, t + 0.26);
    lp.Q.value = 2.2; // 一点共振，听起来像“炸开”而不是沙沙声
    var ng = s.add(envGain(t, 0.46, 0.004, 0.3));
    n.connect(lp); lp.connect(ng); ng.connect(s.out);

    // 尸体砸地的低频
    var o = s.add(osc('sine', 140, t));
    o.frequency.exponentialRampToValueAtTime(52, t + 0.24);
    var og = s.add(envGain(t, 0.32, 0.006, 0.26));
    o.connect(og); og.connect(s.out);

    s.done(t + 0.35);
  }

  /** hurt：玩家受伤，闷的低频 —— 低通裹住的短促闷响 */
  function sHurt(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(240, t + 0.2);

    var o = s.add(osc('sine', 165, t));
    o.frequency.exponentialRampToValueAtTime(62, t + 0.22);
    var og = s.add(envGain(t, 0.42, 0.008, 0.24));
    o.connect(og); og.connect(lp);
    lp.connect(s.out);

    // 一点中频躯干，避免只剩次低频、笔记本小喇叭听不见
    var mid = s.add(osc('triangle', 230, t));
    mid.frequency.exponentialRampToValueAtTime(125, t + 0.2);
    var mbp = s.add(ctx.createBiquadFilter());
    mbp.type = 'bandpass';
    mbp.frequency.setValueAtTime(320, t);
    mbp.Q.value = 0.8;
    var mg = s.add(envGain(t, 0.13, 0.006, 0.2));
    mid.connect(mbp); mbp.connect(mg); mg.connect(s.out);

    // 一层很闷的气流，增加“被打中”的体感
    var n = s.add(noiseSrc());
    var nlp = s.add(ctx.createBiquadFilter());
    nlp.type = 'lowpass';
    nlp.frequency.setValueAtTime(420, t);
    var ng = s.add(envGain(t, 0.16, 0.01, 0.12));
    n.connect(nlp); nlp.connect(ng); ng.connect(s.out);

    s.done(t + 0.3);
  }

  /** pickup：经验球，清脆小叮 —— 两个正弦泛音，短促干净 */
  function sPickup(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    // 每颗球随机微调音高，连吃一串时像小小的琶音
    var base = 1320 * (1 + (Math.random() * 0.16 - 0.08));

    var f1 = s.add(envGain(t, 0.3, 0.002, 0.1));
    var o1 = s.add(osc('sine', base, t));
    o1.frequency.exponentialRampToValueAtTime(base * 1.06, t + 0.09);
    o1.connect(f1); f1.connect(s.out);

    var f2 = s.add(envGain(t, 0.14, 0.002, 0.07));
    var o2 = s.add(osc('sine', base * 1.5, t));
    o2.connect(f2); f2.connect(s.out);

    s.done(t + 0.18);
  }

  /** levelup：升级，三音上行（C5 - E5 - G5 织体加厚） */
  function sLevelup(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(5200, t);
    lp.connect(s.out);

    var notes = [523.25, 659.25, 783.99];
    var i;
    for (i = 0; i < notes.length; i++) {
      var at = t + i * 0.1;
      var g = s.add(envGain(at, 0.34, 0.006, 0.22));
      var o = s.add(osc('triangle', notes[i], at));
      // 轻微的起音上滑，音符之间有“弹”的感觉
      o.frequency.setValueAtTime(notes[i] * 0.97, at);
      o.frequency.exponentialRampToValueAtTime(notes[i], at + 0.03);
      o.connect(g); g.connect(lp);

      // 高八度弱层，增加明亮度
      var g2 = s.add(envGain(at, 0.1, 0.006, 0.16));
      var o2 = s.add(osc('sine', notes[i] * 2, at));
      o2.connect(g2); g2.connect(lp);
    }

    s.done(t + 0.5);
  }

  /** boss：Boss 出场，低沉带嘶吼 —— 低频锯齿 + 抖动 LFO + 粗糙噪声 */
  function sBoss(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(260, t);
    lp.frequency.exponentialRampToValueAtTime(900, t + 0.25);
    lp.frequency.exponentialRampToValueAtTime(220, t + 0.54);
    lp.Q.value = 4;
    lp.connect(s.out);

    // 两个微失谐的低音锯齿，制造“粗糙的吼”
    var o1 = s.add(osc('sawtooth', 55, t));
    var o2 = s.add(osc('sawtooth', 58.5, t));
    var og = s.add(envGain(t, 0.34, 0.05, 0.48));
    o1.connect(og); o2.connect(og); og.connect(lp);

    // 高八度的弱声部：中频有内容，小喇叭上也能听到“吼”
    var o3 = s.add(osc('sawtooth', 110, t));
    var og3 = s.add(envGain(t, 0.11, 0.06, 0.46));
    o3.connect(og3); og3.connect(lp);

    // 7.5Hz 的颤音，模拟声带抖动
    var lfo = s.add(osc('sine', 7.5, t));
    var lfoG = s.add(ctx.createGain());
    lfoG.gain.value = 9;
    lfo.connect(lfoG); lfoG.connect(o1.frequency); lfoG.connect(o2.frequency);

    // 一层低通噪声当“呼哧”的气流
    var n = s.add(noiseSrc());
    var nlp = s.add(ctx.createBiquadFilter());
    nlp.type = 'lowpass';
    nlp.frequency.setValueAtTime(900, t);
    nlp.frequency.exponentialRampToValueAtTime(300, t + 0.48);
    var ng = s.add(envGain(t, 0.2, 0.08, 0.42));
    n.connect(nlp); nlp.connect(ng); ng.connect(s.out);

    s.done(t + 0.57);
  }

  /** stage：过关，短促上扬 —— 双音扫频 + 一声短促亮音收尾 */
  function sStage(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var lp = s.add(ctx.createBiquadFilter());
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1800, t);
    lp.frequency.exponentialRampToValueAtTime(6000, t + 0.2);
    lp.connect(s.out);

    var o = s.add(osc('sawtooth', 330, t));
    o.frequency.exponentialRampToValueAtTime(790, t + 0.2);
    var g = s.add(envGain(t, 0.34, 0.01, 0.22));
    o.connect(g); g.connect(lp);

    // 纯五度跟随，上扬更有“胜利感”
    var o2 = s.add(osc('triangle', 495, t));
    o2.frequency.exponentialRampToValueAtTime(1185, t + 0.2);
    var g2 = s.add(envGain(t, 0.22, 0.01, 0.2));
    o2.connect(g2); g2.connect(lp);

    // 尾巴上的一颗小亮点
    var g3 = s.add(envGain(t + 0.17, 0.18, 0.004, 0.12));
    var o3 = s.add(osc('sine', 1568, t + 0.17));
    o3.connect(g3); g3.connect(s.out);

    s.done(t + 0.34);
  }

  /** spit：敌人吐弹，短滑音 —— 方波下滑过带通，带一点气声 */
  function sSpit(t, vol) {
    var s = startSound(t); s.out.gain.value = vol;

    var bp = s.add(ctx.createBiquadFilter());
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1100, t);
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.16);
    bp.Q.value = 2.4;
    bp.connect(s.out);

    var o = s.add(osc('square', 760, t));
    o.frequency.exponentialRampToValueAtTime(270, t + 0.15);
    var g = s.add(envGain(t, 0.36, 0.006, 0.15));
    o.connect(g); g.connect(bp);

    var n = s.add(noiseSrc());
    var ng = s.add(envGain(t, 0.14, 0.004, 0.08));
    n.connect(ng); ng.connect(bp);

    s.done(t + 0.2);
  }

  /* ================= 音名表 ================= */
  var SOUNDS = {
    hit: sHit,
    crit: sCrit,
    kill: sKill,
    hurt: sHurt,
    pickup: sPickup,
    levelup: sLevelup,
    boss: sBoss,
    stage: sStage,
    spit: sSpit
  };

  /* ================= 对外接口 ================= */

  /**
   * 初始化音频上下文。由用户第一次点击 / 按键时调用。
   * 重复调用安全，只会创建一次 AudioContext。
   * 若首次调用不在手势里，会挂上一次性解锁监听，等下一次点击/按键自动恢复。
   * @returns {boolean} AudioContext 是否就绪（创建成功）
   */
  function init() {
    try {
      if (!ensure()) return false;
      bindUnlock();          // 万一首次调用不在手势里，后续手势会补上解锁
      resumeQuietly();
      return true;
    } catch (e) {
      return false;
    }
  }

  /**
   * 播放音效。未解锁 / 静音 / 音名不存在 / 节流中 时一律静默返回，绝不抛错。
   * @param {string} name 音名
   * @param {{vol?:number}} [opt] vol: 0~1，默认 1
   * @returns {boolean} 是否真的发声了
   */
  function play(name, opt) {
    try {
      if (!ctx || muted) return false;
      // 没有用户手势解锁时：静默返回，绝不抛错
      if (ctx.state !== 'running') { resumeQuietly(); return false; }

      var fn = SOUNDS[name];
      if (!fn) return false;

      var vol = 1;
      if (opt && typeof opt.vol === 'number' && isFinite(opt.vol)) vol = opt.vol;
      if (!(vol > 0)) return false;                 // 0 或负数直接跳过
      if (vol > 1) vol = 1;

      var now = ctx.currentTime;
      var gap = GAP[name] || 0.03;
      if (lastAt[name] && now - lastAt[name] < gap) return false;
      if (voices >= MAX_VOICES) return false;

      lastAt[name] = now;
      voices++;
      try {
        fn(now + 0.005, vol);                       // 5ms 预排，避免调度抖动
      } catch (e) {
        if (voices > 0) voices--;                   // 单次失败不污染计数
        return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  /** 静音开关；在 AudioContext 建好前调用也安全（状态会被记住） */
  function setMuted(v) {
    muted = !!v;
    rampMaster();
    return muted;
  }

  /** 把当前「静音 + 音量」写进总音量节点（没有 ctx 时就只记状态） */
  function rampMaster() {
    if (master && ctx) {
      try {
        var t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setValueAtTime(master.gain.value, t);
        master.gain.linearRampToValueAtTime(muted ? 0 : MASTER_VOL * vol, t + 0.03);
      } catch (e) { /* 忽略 */ }
    }
  }

  /** 音量 0~1（game.js 在设置面板拖动滑块时调） */
  function setVolume(v) {
    var n = Number(v);
    if (!isFinite(n)) return vol;
    vol = Math.max(0, Math.min(1, n));
    rampMaster();
    return vol;
  }

  /** 当前音量 0~1 */
  function getVolume() {
    return vol;
  }

  /** 当前是否静音 */
  function isMuted() {
    return muted;
  }

  /* 挂到 window，方便 <script src="audio.js"> 直接用 */
  global.SFX = {
    init: init,
    play: play,
    setMuted: setMuted,
    isMuted: isMuted,
    setVolume: setVolume,
    getVolume: getVolume
  };
})(typeof window !== 'undefined' ? window : this);
