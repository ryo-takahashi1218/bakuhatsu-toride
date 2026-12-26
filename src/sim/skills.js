import { AIM_MIN_Y, FORT, SKILLS, TICKS_PER_SECOND } from './data.js';
import { ROUTES, addFall, densest, leadOf, place, routeLength } from './combat.js';

// 狙える敵が 1 体もいなければ false を返し、たまりは減らさない
const USE = {
  airstrike(run, targets) {
    if (run.falls.every((fall) => fall.alive)) return false;
    const route = ROUTES[run.stageIndex];
    // 歩く敵の先頭を基準にする。飛ぶ敵しかいないときは、一番進んだ敵の進み具合を道に当てはめる
    let walked = -1;
    let flown = 0;
    for (const slot of targets) {
      const m = run.monsters[slot];
      if (m.flying) flown = Math.max(flown, m.progress / routeLength(route, m));
      else walked = Math.max(walked, m.progress);
    }
    const front = walked >= 0 ? walked : flown * route.total;
    const { count, spacing, firstTicks, gapTicks, damage, blast } = SKILLS.airstrike;
    const lead = run.lead;
    lead.flying = false;
    lead.lane = 0;
    lead.progress = front;
    place(route, lead);
    run.events.push({ type: 'skill', id: 'airstrike', x: lead.x, y: lead.y });
    const bombs = count * (1 + run.perks.carpet);
    for (let i = 0; i < bombs; i++) {
      lead.progress = Math.max(0, front - (i * spacing) / (1 + run.perks.carpet));
      place(route, lead);
      const ticks = firstTicks + i * gapTicks;
      if (addFall(run, ticks, lead.x, lead.y, damage * run.effects.damageScale, blast * run.effects.blastScale, 'bomb')) {
        run.events.push({ type: 'bombDrop', x: lead.x, y: lead.y, ticks });
      }
    }
  },

  freeze(run) {
    const { ticks } = SKILLS.freeze;
    run.events.push({ type: 'skill', id: 'freeze', x: FORT.x, y: FORT.y });
    for (const m of run.monsters) {
      if (!m.alive) continue;
      m.freezeTicks = ticks;
    }
  },

  meteor(run, targets) {
    const { ticks, damage, blast } = SKILLS.meteor;
    const r = blast * run.effects.blastScale;
    const { x, y } = leadOf(run, run.monsters[densest(run, r, targets)], ticks, TICKS_PER_SECOND);
    if (!addFall(run, ticks, x, y, damage * run.effects.damageScale, r, 'meteor')) return false;
    run.events.push({ type: 'skill', id: 'meteor', x, y });
    run.events.push({ type: 'meteorDrop', x, y, ticks });
  },
};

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
  skill.charge = 0;
  skill.ready = false;
}
