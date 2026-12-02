import fs from 'fs';

const html = fs.readFileSync('public/index.html', 'utf8');
const css = fs.readFileSync('public/style.css', 'utf8');
const js = fs.readFileSync('public/game.js', 'utf8');

const lvwrap = html.includes('<div class="lvwrap">');
const wslots = html.includes('id="wslots"');
const sslots = html.includes('id="sslots"');
const cardrowW = html.includes('id="cardrow-w"');
const cardrowS = html.includes('id="cardrow-s"');
const rerollMid = /cardrow-w[\s\S]*?rerollBtn[\s\S]*?cardrow-s/.test(html);
const skillsHud = html.includes('id="skills"');
const ver = html.includes('v0.9.0');

const slot4 = js.includes("renderSlots($('wslots'), 4");
const slot6 = js.includes("renderSlots($('sslots'), 6");
const lvwrapFlex = /\.lvwrap\s*\{[\s\S]*?display:\s*flex/.test(css);
const media720 = /@media \(max-width:\s*720px\)/.test(css);
const slotEmpty = css.includes('.slot.empty');
const cardEmpty = css.includes('.cardempty');

console.log('=== 选牌界面 DOM 结构 ===');
console.log('lvwrap 三列容器:', lvwrap);
console.log('wslots(左武器槽):', wslots, ' sslots(右技能槽):', sslots);
console.log('cardrow-w(上组):', cardrowW, ' cardrow-s(下组):', cardrowS);
console.log('reroll 在两组中间:', rerollMid);
console.log('#skills HUD 行:', skillsHud);
console.log('版本号 v0.9.0:', ver);
console.log('renderSlots 武器 4 格:', slot4, ' 技能 6 格:', slot6);
console.log('.lvwrap flex:', lvwrapFlex, ' @media 720px:', media720, ' .slot.empty:', slotEmpty, ' .cardempty:', cardEmpty);
