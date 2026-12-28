import { AIM_MIN_Y, FORT, SKILLS, TICKS_PER_SECOND } from './data.js';
import { skillScaleOf } from './endless.js';
import { addBlast, followMeteor, stopAll } from './procs.js';
import { dropMines } from './towers.js';
import { growSpikes, noteSkill, pullTo } from './triggers.js';
import { ROUTES, addFall, densest, fill, hurt, leadOf, place } from './combat.js';

const GUN = { count: 12, r: 16, step: 22, gap: 3 };
const WIND_TICKS = 3 * TICKS_PER_SECOND;
const ROD_TICKS = 5 * TICKS_PER_SECOND;
const LAST_BOMB_SCALE = 1.8;
const SECOND = { ticks: 2 * TICKS_PER_SECOND, max: 10 };
const CROSS = [-68, -34, 34, 68];
const PULL_RADIUS = 150;
const TWIN_TICKS = TICKS_PER_SECOND;
const SECOND_WAVE_TICKS = 5 * TICKS_PER_SECOND;

// 狙える敵が 1 体もいなければ false を返し、たまりは減らさない
const USE = {
  airstrike(run, targets) {
    if (run.falls.every((fall) => fall.alive)) return false;
    const route = ROUTES[run.stageIndex];
    let front = 0;
    for (const slot of targets) front = Math.max(front, run.monsters[slot].progress);
    const { count, spacing, firstTicks, gapTicks, damage, blast } = SKILLS.airstrike;
    const lead = run.lead;
    lead.lane = 0;
    lead.progress = front;
    place(route, lead);
    run.events.push({ type: 'skill', id: 'airstrike', x: lead.x, y: lead.y });
    const { radius } = run.effects.of.airstrike;
    const power = run.effects.of.airstrike.damage * skillScaleOf(run);
    const bombs = (count + run.effects.bombs) * (1 + run.perks.carpet);
    for (let i = 0; i < bombs; i++) {
      lead.progress = Math.max(0, front - (i * spacing) / (1 + run.perks.carpet));
      place(route, lead);
      const ticks = firstTicks + i * gapTicks;
      const last = run.effects.lastBomb > 0 && i === bombs - 1;
      if (run.effects.secondStrike > 0 && i < SECOND.max) {
        addBlast(run, ticks + SECOND.ticks, lead.x, lead.y, blast * radius, damage * power * run.effects.secondStrike, 'second');
        run.events.push({ type: 'bombDrop', x: lead.x, y: lead.y, ticks: ticks + SECOND.ticks });
      }
      if (addFall(run, ticks, lead.x, lead.y, damage * power * (last ? 1 + run.effects.lastBomb : 1), blast * radius * (last ? LAST_BOMB_SCALE : 1), 'bomb')) {
        run.events.push({ type: 'bombDrop', x: lead.x, y: lead.y, ticks });
      }
    }
    if (run.effects.cross > 0) {
      lead.progress = front;
      place(route, lead);
      for (const far of CROSS) {
        const x = lead.x - lead.dirY * far;
        const y = lead.y + lead.dirX * far;
        addBlast(run, firstTicks, x, y, blast * radius, damage * power * run.effects.cross, 'cross');
        run.events.push({ type: 'bombDrop', x, y, ticks: firstTicks, aside: true });
      }
    }
    if (run.effects.gun > 0) {
      for (let i = 0; i < GUN.count; i++) {
        lead.progress = Math.max(0, front - i * GUN.step);
        place(route, lead);
        addBlast(run, firstTicks + i * GUN.gap, lead.x, lead.y, GUN.r, damage * power * run.effects.gun, 'gun');
      }
    }
    if (run.effects.airMines > 0) dropMines(run, front, run.effects.airMines);
    if (run.effects.rodRate > 0) run.rodUntil = run.tick + ROD_TICKS;
    if (run.effects.supply > 0) {
      run.coins += run.effects.supply;
      run.coinsEarned += run.effects.supply;
      run.events.push({ type: 'coin', x: FORT.x, y: FORT.y, amount: run.effects.supply });
    }
  },

  freeze(run) {
    const { ticks } = SKILLS.freeze;
    run.events.push({ type: 'skill', id: 'freeze', x: FORT.x, y: FORT.y });
    stopAll(run, ticks / TICKS_PER_SECOND + run.effects.freezeSeconds);
    growSpikes(run);
    if (run.effects.windRate > 0) run.windUntil = run.tick + WIND_TICKS;
    if (run.effects.secondFreeze > 0) run.procs.secondWave = Math.min(run.procs.secondWave, run.tick + SECOND_WAVE_TICKS);
    if (run.effects.freezeDamage === 0) return;
    const frostbite = run.effects.freezeDamage * skillScaleOf(run);
    for (let slot = 0; slot < run.monsters.length && !run.ended; slot++) {
      if (run.monsters[slot].alive) hurt(run, slot, frostbite, 0, -1, false, false, 'freeze');
    }
  },

  meteor(run, targets) {
    const { ticks, damage, blast } = SKILLS.meteor;
    const { radius } = run.effects.of.meteor;
    const power = run.effects.of.meteor.damage * skillScaleOf(run);
    const r = blast * radius;
    const { x, y } = leadOf(run, run.monsters[densest(run, r, targets)], ticks, TICKS_PER_SECOND);
    if (!addFall(run, ticks, x, y, damage * power, r, 'meteor')) return false;
    run.events.push({ type: 'skill', id: 'meteor', x, y });
    run.events.push({ type: 'meteorDrop', x, y, ticks });
    run.triggers.meteors += 1;
    pullTo(run, x, y, PULL_RADIUS, run.effects.meteorPull);
    if (run.effects.twin > 0) {
      const away = targets.filter((slot) => Math.hypot(run.monsters[slot].x - x, run.monsters[slot].y - y) > r);
      const other = run.monsters[densest(run, r, away.length > 0 ? away : targets)];
      const at = leadOf(run, other, ticks + TWIN_TICKS, TICKS_PER_SECOND);
      addBlast(run, ticks + TWIN_TICKS, at.x, at.y, r, damage * power * run.effects.twin, 'twin');
      run.events.push({ type: 'meteorDrop', x: at.x, y: at.y, ticks: ticks + TWIN_TICKS });
    }
    followMeteor(run, x, y, ticks, damage * power);
    const plane = run.effects.call > 0 && run.skills.find((skill) => skill.id === 'airstrike');
    if (plane) fill(plane, plane.need * run.effects.call);
  },
};

// 硬い敵が来るステージでも使えるように、時間でもためる。無限モードでは、早い負けが増えるので足さない
export function chargeByTime(run) {
  if (run.stage.endless) return;
  for (const skill of run.skills) fill(skill, SKILLS[skill.id].need / (SKILLS[skill.id].seconds * TICKS_PER_SECOND));
}

export function useSkill(run, id) {
  const skill = run.skills.find((candidate) => candidate.id === id);
  if (!skill?.ready) return;
  const targets = run.targets;
  targets.length = 0;
  for (let slot = 0; slot < run.monsters.length; slot++) {
    const m = run.monsters[slot];
    if (m.alive && m.y >= AIM_MIN_Y) targets.push(slot);
  }
  if (targets.length === 0 || USE[id](run, targets) === false) return;
  noteSkill(run, id);
  skill.charge = Math.max(0, skill.charge - skill.need);
  skill.ready = skill.charge >= skill.need;
}
