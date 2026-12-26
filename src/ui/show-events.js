import { FORT, LIMITS, MONSTERS } from '../sim/data.js';
import {
  blowAway, bossArrive, breachFort, dropCoins, dropTower, explode, fellBoss, flinch, forgetSlot, launch, refuseTap, showBanner,
  splitOut, upgradeTower,
} from './fx.js';
import { TURRET_LIFT } from './sprites.js';

const MUZZLE_REACH = 20;

// 分かれた子が親の slot を使い回すので、倒れた位置は別に覚える
const fellX = new Float32Array(LIMITS.monsters);
const fellY = new Float32Array(LIMITS.monsters);

export function showEvents(fx, run, events) {
  let bossCoin = false;
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    switch (event.type) {
      case 'spawn':
        forgetSlot(fx, event.slot);
        if (event.fromSlot !== undefined) {
          splitOut(fx, event.slot, run.monsters[event.slot], fellX[event.fromSlot], fellY[event.fromSlot]);
        }
        break;
      case 'launch': {
        // 出来事の angle は 1 本ごとに開いた向きなので、砲口には発射機の向きを使う
        const { angle } = run.towers[event.pad];
        const { x, y } = run.stage.pads[event.pad];
        launch(fx, event.pad, x + Math.cos(angle) * MUZZLE_REACH, y - TURRET_LIFT + Math.sin(angle) * MUZZLE_REACH, angle);
        break;
      }
      case 'explode':
        explode(fx, event.x, event.y, event.r, event.power);
        break;
      case 'hit':
        if (!event.killed) {
          flinch(fx, event.slot, run.monsters[event.slot]);
          break;
        }
        fellX[event.slot] = event.x;
        fellY[event.slot] = event.y;
        if (MONSTERS[event.kind].boss) {
          fellBoss(fx, event.kind, event.x, event.y);
          // ボスのコインは fellBoss が出す
          bossCoin = true;
        } else {
          blowAway(fx, event.kind, event.x, event.y, event.dx, event.dy);
        }
        break;
      case 'coin':
        if (bossCoin) bossCoin = false;
        else dropCoins(fx, event.x, event.y, event.amount);
        break;
      case 'leak':
        breachFort(fx, FORT.x, FORT.y);
        break;
      case 'wave':
        showBanner(fx, `ウェーブ ${event.index + 1}`, false);
        break;
      case 'boss':
        bossArrive(fx);
        showBanner(fx, `ボス ${MONSTERS[run.monsters[event.slot].kind].name}`, true);
        break;
      case 'build':
        dropTower(fx, event.pad);
        break;
      case 'upgrade':
        upgradeTower(fx, event.pad);
        break;
      case 'denied':
        refuseTap(fx, event.pad);
        break;
    }
  }
}
