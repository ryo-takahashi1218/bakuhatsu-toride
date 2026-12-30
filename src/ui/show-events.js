import { FORT, LIMITS } from '../sim/data.js';
import { reachOf } from '../sim/run.js';
import {
  beginBlast, blowAway, breachFort, countKill, dropCoins, dropTower, endBlasts, explode, flinch, forgetSlot, launch, refuseTap, shatterIce, showBanner, showReach, startFinale,
  splitOut, upgradeTower,
} from './fx.js';
import { flavorExplosion, showAddedBlast, showUnlockEvent } from './fx-unlocks.js';
import { TURRET_LIFT } from './sprites.js';
import { upgradeText } from './totals.js';

const MUZZLE_REACH = 20;

// 分かれた子が親の slot を使い回すので、倒れた位置は別に覚える
const fellX = new Float32Array(LIMITS.monsters);
const fellY = new Float32Array(LIMITS.monsters);
const lastKill = { x: 0, y: 0 };

function showTowerReach(fx, run, pad) {
  const { type, level } = run.towers[pad];
  showReach(fx, pad, reachOf(run, type, level));
}

export function showEvents(fx, run, events) {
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
        beginBlast(fx, event.x, event.y);
        if (showAddedBlast(fx, event)) break;
        explode(fx, event.x, event.y, event.r, event.power);
        flavorExplosion(fx, event.kind, event.x, event.y, event.r);
        break;
      case 'hit':
        if (!event.killed) {
          flinch(fx, event.slot, run.monsters[event.slot]);
          break;
        }
        fellX[event.slot] = event.x;
        fellY[event.slot] = event.y;
        lastKill.x = event.x;
        lastKill.y = event.y;
        countKill(fx);
        blowAway(fx, event.kind, event.x, event.y, event.dx, event.dy, event.blast === true);
        if (event.crumbled) shatterIce(fx, event.x, event.y);
        break;
      case 'coin':
        dropCoins(fx, event.x, event.y, event.amount);
        break;
      case 'end': {
        const { x, y } = event.won ? lastKill : FORT;
        startFinale(fx, { won: event.won, x, y, path: run.stage.path, monsters: run.monsters });
        break;
      }
      case 'leak':
        breachFort(fx, FORT.x, FORT.y);
        break;
      case 'wave':
        showBanner(fx, event.rush ? `ラッシュ！　ウェーブ ${event.index + 1}` : `ウェーブ ${event.index + 1}　+${event.coins}枚`);
        break;
      case 'build':
        dropTower(fx, event.pad);
        showTowerReach(fx, run, event.pad);
        break;
      case 'upgrade':
        upgradeTower(fx, event.pad, upgradeText(run, run.towers[event.pad]));
        showTowerReach(fx, run, event.pad);
        break;
      case 'denied':
        refuseTap(fx, event.pad);
        break;
      default:
        showUnlockEvent(fx, run, event);
    }
  }
  endBlasts(fx);
}
