// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin
// filled with the backdrop colour. Everything is drawn from code: the
// circuit, the kerbs, the chequered line, the cars, the HUD and the panels.
// Text that holds a number is rebuilt only when the number changes, so a
// frame allocates almost nothing.
import { BOOST_PADS, CAR, FIELD, FONT, NITRO, PALETTE, TOTAL_LAPS, TRACK } from './config.js';
import { pointAt } from './track.js';
import { speedKmh } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const HUD_H = 62;

function formatTime(seconds, empty) {
  if (!seconds || seconds <= 0) return empty || '--:--.--';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest.toFixed(2)}`;
}

function cachedLabel(prefix) {
  let value = '';
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const lapLabel = cachedLabel('LAP ');
  const speedLabel = cachedLabel('');
  const timeLabel = cachedLabel('');
  const bestLabel = cachedLabel('BEST ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, baseline) {
    if (!fonts.has(size)) fonts.set(size, `bold ${size}px ${FONT}`);
    context.font = fonts.get(size);
    context.fillStyle = color;
    context.textAlign = align;
    context.textBaseline = baseline || 'alphabetic';
    context.fillText(value, x, y);
  }

  function roundRect(x, y, w, h, r) {
    context.beginPath();
    context.moveTo(x + r, y);
    context.arcTo(x + w, y, x + w, y + h, r);
    context.arcTo(x + w, y + h, x, y + h, r);
    context.arcTo(x, y + h, x, y, r);
    context.arcTo(x, y, x + w, y, r);
    context.closePath();
  }

  function drawGrass(state) {
    context.fillStyle = PALETTE.grass;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Mow stripes across the grass, alternating light and dark.
    context.fillStyle = PALETTE.grassLight;
    for (let x = 0; x < FIELD.width; x += 160) context.fillRect(x, 0, 80, FIELD.height);
    context.fillStyle = PALETTE.infield;
    context.beginPath();
    context.ellipse(640, 360, 330, 190, 0, 0, Math.PI * 2);
    context.fill();
    // Trees, with a lighter crown on top.
    for (const tree of state.trees) {
      context.fillStyle = PALETTE.tree;
      context.beginPath();
      context.arc(tree.x, tree.y, tree.r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = PALETTE.treeLight;
      context.beginPath();
      context.arc(tree.x - tree.r * 0.25, tree.y - tree.r * 0.25, tree.r * 0.55, 0, Math.PI * 2);
      context.fill();
    }
    // Grandstand along the bottom straight, below the track.
    context.fillStyle = PALETTE.grandstandRoof;
    context.fillRect(330, 668, 620, 26);
    context.fillStyle = PALETTE.grandstand;
    context.fillRect(330, 682, 620, 12);
    context.fillStyle = PALETTE.crowd;
    for (let x = 342; x < 940; x += 14) {
      context.fillRect(x, 672, 6, 6);
      context.fillStyle = x % 28 === 0 ? '#e5484d' : x % 42 === 0 ? '#3b82f6' : PALETTE.crowd;
    }
  }

  function drawTrack(state) {
    const track = state.track;
    const pts = track.points;
    // Asphalt: one wide stroke along the centreline, then a lighter inner stroke.
    context.lineJoin = 'round';
    context.lineCap = 'round';
    context.beginPath();
    context.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i += 1) context.lineTo(pts[i].x, pts[i].y);
    context.closePath();
    context.strokeStyle = PALETTE.asphalt;
    context.lineWidth = TRACK.width;
    context.stroke();
    context.strokeStyle = PALETTE.asphaltLight;
    context.lineWidth = TRACK.width - 16;
    context.stroke();
    // White edge lines, left and right of the centreline.
    for (const side of [-1, 1]) {
      context.beginPath();
      for (let i = 0; i < pts.length; i += 1) {
        const p = pts[i];
        const x = p.x - Math.sin(p.angle) * side * (TRACK.halfWidth - 4);
        const y = p.y + Math.cos(p.angle) * side * (TRACK.halfWidth - 4);
        if (i === 0) context.moveTo(x, y);
        else context.lineTo(x, y);
      }
      context.closePath();
      context.strokeStyle = PALETTE.edge;
      context.lineWidth = 3;
      context.stroke();
    }
    // Centre dashed line.
    context.beginPath();
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i];
      if (i === 0) context.moveTo(p.x, p.y);
      else context.lineTo(p.x, p.y);
    }
    context.closePath();
    context.strokeStyle = PALETTE.centreLine;
    context.lineWidth = 3;
    context.setLineDash([22, 26]);
    context.stroke();
    context.setLineDash([]);
    // Red/white kerbs where the road bends hardest.
    for (let i = 0; i < pts.length; i += 8) {
      const p = pts[i];
      if (p.curvature < 0.0016) continue;
      const red = Math.floor(i / 8) % 2 === 0;
      context.fillStyle = red ? PALETTE.kerbRed : PALETTE.kerbWhite;
      for (const side of [-1, 1]) {
        const x = p.x - Math.sin(p.angle) * side * (TRACK.halfWidth + 2);
        const y = p.y + Math.cos(p.angle) * side * (TRACK.halfWidth + 2);
        context.save();
        context.translate(x, y);
        context.rotate(p.angle);
        context.fillRect(-7, -5, 14, 10);
        context.restore();
      }
    }
    // Boost pads: orange chevrons on the tarmac.
    for (const pad of state.features.pads) {
      context.save();
      context.translate(pad.x, pad.y);
      context.rotate(pad.angle);
      context.fillStyle = PALETTE.boost;
      for (let c = -1; c <= 1; c += 1) {
        context.beginPath();
        context.moveTo(c * 16 - 8, -34);
        context.lineTo(c * 16 + 8, 0);
        context.lineTo(c * 16 - 8, 34);
        context.lineTo(c * 16 - 2, 0);
        context.closePath();
        context.fill();
      }
      context.restore();
    }
    // Oil slicks.
    for (const slick of state.features.slicks) {
      context.fillStyle = PALETTE.oil;
      context.beginPath();
      context.ellipse(slick.x, slick.y, slick.radius, slick.radius * 0.7, 0.4, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.25)';
      context.beginPath();
      context.ellipse(slick.x - 7, slick.y - 5, 8, 4, 0.4, 0, Math.PI * 2);
      context.fill();
    }
    // The finish line: a chequered band across the road at along 0.
    const line = pointAt(track, 0);
    context.save();
    context.translate(line.x, line.y);
    context.rotate(line.angle);
    const cols = 8;
    const rows = 2;
    const cell = (TRACK.width - 8) / cols;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        context.fillStyle = (r + c) % 2 === 0 ? PALETTE.checkLight : PALETTE.checkDark;
        context.fillRect(-TRACK.halfWidth + 4 + c * cell, -9 + r * 9, cell, 9);
      }
    }
    context.restore();
    // "START" painted on the tarmac just past the line.
    const past = pointAt(track, 58);
    context.save();
    context.translate(past.x, past.y);
    context.rotate(past.angle);
    text('START', 0, 7, 22, 'rgba(255,255,255,0.85)', 'center', 'middle');
    context.restore();
  }

  function drawCar(car) {
    context.save();
    context.translate(car.x, car.y);
    // Soft shadow, offset down-right.
    context.fillStyle = 'rgba(0,0,0,0.30)';
    context.beginPath();
    context.ellipse(3, 4, CAR.length * 0.55, CAR.width * 0.62, car.angle, 0, Math.PI * 2);
    context.fill();
    context.rotate(car.angle);
    // Wheels.
    context.fillStyle = '#101010';
    for (const wx of [-11, 11]) {
      for (const wy of [-11, 11]) context.fillRect(wx - 5, wy - 3, 10, 6);
    }
    // Body.
    context.fillStyle = car.color;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    context.fill();
    context.strokeStyle = car.dark;
    context.lineWidth = 2;
    context.stroke();
    // Nose stripe and cockpit.
    context.fillStyle = car.dark;
    context.fillRect(CAR.length / 2 - 8, -CAR.width / 2 + 3, 5, CAR.width - 6);
    context.fillStyle = '#1b2430';
    roundRect(-4, -6, 12, 12, 3);
    context.fill();
    // Rear wing.
    context.fillStyle = car.dark;
    context.fillRect(-CAR.length / 2 - 2, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Number on the roof.
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.arc(2, 0, 6, 0, Math.PI * 2);
    context.fill();
    text(String(car.index + 1), 2, 0, 9, '#111111', 'center', 'middle');
    // Headlights.
    context.fillStyle = '#fff8c0';
    context.fillRect(CAR.length / 2 - 1, -7, 3, 3);
    context.fillRect(CAR.length / 2 - 1, 4, 3, 3);
    context.restore();
    // Sparks when the car scrapes the wall or another car.
    if (car.spark > 0) {
      context.fillStyle = '#ffd76a';
      for (let i = 0; i < 5; i += 1) {
        const a = car.angle + Math.PI + (i - 2) * 0.35;
        context.beginPath();
        context.arc(car.x + Math.cos(a) * 20, car.y + Math.sin(a) * 20, 2.5, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Nitro flame.
    if (car.boosting) {
      context.fillStyle = '#ff9d2e';
      context.save();
      context.translate(car.x, car.y);
      context.rotate(car.angle);
      context.beginPath();
      context.moveTo(-CAR.length / 2 - 2, -6);
      context.lineTo(-CAR.length / 2 - 16, 0);
      context.lineTo(-CAR.length / 2 - 2, 6);
      context.closePath();
      context.fill();
      context.restore();
    }
    // The player's marker: a yellow arrow and YOU above the car.
    if (car.player) {
      context.fillStyle = PALETTE.speed;
      context.beginPath();
      context.moveTo(car.x, car.y - 30);
      context.lineTo(car.x - 7, car.y - 40);
      context.lineTo(car.x + 7, car.y - 40);
      context.closePath();
      context.fill();
      text('YOU', car.x, car.y - 44, 13, PALETTE.speed, 'center', 'alphabetic');
    }
  }

  function drawStandings(state) {
    // Infield board: the live order, so the race reads without a minimap.
    const x = 470;
    const y = 252;
    const w = 340;
    const h = 34 + state.standings.length * 26;
    context.fillStyle = 'rgba(10, 16, 20, 0.78)';
    roundRect(x, y, w, h, 10);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.stroke();
    text('STANDINGS', 640, y + 24, 17, PALETTE.speed, 'center', 'alphabetic');
    for (let i = 0; i < state.standings.length; i += 1) {
      const car = state.standings[i];
      const rowY = y + 34 + i * 26;
      context.fillStyle = car.color;
      context.fillRect(x + 18, rowY + 2, 14, 14);
      text(`${i + 1}`, x + 44, rowY + 15, 15, PALETTE.text, 'left', 'alphabetic');
      text(car.name, x + 66, rowY + 15, 15, car.player ? PALETTE.speed : PALETTE.text, 'left', 'alphabetic');
      const lapText = car.finished ? 'FINISH' : `LAP ${Math.min(car.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`;
      text(lapText, x + w - 18, rowY + 15, 14, PALETTE.muted, 'right', 'alphabetic');
    }
  }

  function drawHud(state) {
    const player = state.player;
    context.fillStyle = PALETTE.hud;
    context.fillRect(0, 0, FIELD.width, HUD_H);
    context.fillStyle = PALETTE.panelEdge;
    context.fillRect(0, HUD_H, FIELD.width, 3);
    context.textBaseline = 'alphabetic';
    text('SUNSET RIDGE', 20, 22, 15, PALETTE.muted, 'left', 'alphabetic');
    text(lapLabel(`${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`), 20, 52, 26, PALETTE.text, 'left', 'alphabetic');
    // Position, big and central-left, as one label so nothing overlaps.
    text(`P${player.position}/6`, 290, 50, 34, player.position === 1 ? PALETTE.speed : PALETTE.text, 'left', 'alphabetic');
    // Speed, the biggest number on screen, dead centre; km/h sits to its right.
    text(speedLabel(String(speedKmh(player.speed))), 620, 48, 42, PALETTE.speed, 'center', 'alphabetic');
    text('km/h', 682, 48, 14, PALETTE.muted, 'left', 'alphabetic');
    // Nitro bar under the speed.
    context.fillStyle = '#222222';
    context.fillRect(560, 56, 160, 5);
    context.fillStyle = player.nitro > 25 ? '#ff8c1a' : PALETTE.danger;
    context.fillRect(560, 56, 160 * (player.nitro / NITRO.max), 5);
    text('NITRO', 726, 52, 11, PALETTE.muted, 'left', 'alphabetic');
    // Times on the right.
    text(timeLabel(formatTime(state.raceTime, '0:00.00')), 1260, 26, 22, PALETTE.text, 'right', 'alphabetic');
    text(bestLabel(formatTime(player.bestLap)), 1260, 52, 16, PALETTE.muted, 'right', 'alphabetic');
    // Controls hint along the bottom.
    text('↑ accelerate   ↓ brake   ← → steer   SPACE nitro   P pause   M mute', 640, 714, 14, 'rgba(255,255,255,0.75)', 'center', 'alphabetic');
  }

  function drawMessage(state) {
    if (!state.message || state.messageTimer <= 0) return;
    const big = state.message === 'GO!' || state.message === 'FINISH!' || state.message === 'FINAL LAP!';
    // Above the infield standings board, over the top straight: never on top of it.
    text(state.message, 640, 208, big ? 58 : 42, state.message === 'GO!' ? '#7dff8a' : PALETTE.speed, 'center', 'alphabetic');
  }

  function drawPanel(title, lines, prompt) {
    const width = 640;
    const height = 150 + lines.length * 34 + 64;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.stroke();
    text(title, FIELD.width / 2, y + 66, 46, PALETTE.speed, 'center', 'alphabetic');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 122 + index * 34, 21, PALETTE.text, 'center', 'alphabetic');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.speed, 'center', 'alphabetic');
  }

  function drawCountdown(state) {
    const n = Math.ceil(state.countdown);
    // Above the infield standings board, so the number never covers it.
    text(n > 0 ? String(n) : 'GO!', 640, 208, 100, '#ffffff', 'center', 'alphabetic');
  }

  function drawResults(state, best) {
    const player = state.player;
    const width = 680;
    const height = 150 + state.standings.length * 34 + 110;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    roundRect(x, y, width, height, 14);
    context.fill();
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 3;
    context.stroke();
    const title = player.position === 1 ? 'YOU WIN!' : `P${player.position} — RACE OVER`;
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.speed, 'center', 'alphabetic');
    text(`Total ${formatTime(player.finishTime)}    Best lap ${formatTime(player.bestLap)}`, FIELD.width / 2, y + 100, 20, PALETTE.text, 'center', 'alphabetic');
    for (let i = 0; i < state.standings.length; i += 1) {
      const car = state.standings[i];
      const rowY = y + 132 + i * 34;
      context.fillStyle = car.color;
      context.fillRect(x + 40, rowY - 2, 16, 16);
      text(`${i + 1}`, x + 66, rowY + 12, 19, PALETTE.text, 'left', 'alphabetic');
      text(car.name, x + 100, rowY + 12, 19, car.player ? PALETTE.speed : PALETTE.text, 'left', 'alphabetic');
      const t = car.finished ? formatTime(car.finishTime) : `LAP ${Math.min(car.lap, TOTAL_LAPS)}`;
      text(t, x + width - 40, rowY + 12, 19, PALETTE.text, 'right', 'alphabetic');
    }
    const bestLine = best > 0 ? `Best total ${formatTime(best)}` : '';
    text(bestLine, FIELD.width / 2, y + height - 58, 17, PALETTE.muted, 'center', 'alphabetic');
    text('Press Space or click to race again', FIELD.width / 2, y + height - 28, 21, PALETTE.speed, 'center', 'alphabetic');
  }

  /** Paint one frame: the circuit, then the HUD or a panel for the screen. */
  function draw(state, screen, best, extra) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawGrass(state);
    drawTrack(state);
    // The results panel covers the infield on the over screen, so the board
    // is not drawn there: two standings lists would show through each other.
    if (screen !== SCREEN_OVER) drawStandings(state);
    for (const car of state.cars) drawCar(car);
    if (screen === SCREEN_TITLE) {
      drawHud(state);
      drawPanel('SUNSET RIDGE', ['6 drivers · 3 laps · first across the line wins', 'Boost pads give nitro · oil slicks steal your steering', ''], 'Press Space or click to start');
      return;
    }
    drawHud(state);
    if (screen === SCREEN_COUNTDOWN) drawCountdown(state);
    else if (screen === SCREEN_PAUSED) drawPanel('PAUSED', ['The pack is waiting for you.'], 'Press P to resume');
    else if (screen === SCREEN_OVER) drawResults(state, best);
    else drawMessage(state);
    if (extra && extra.flash) drawMessage(state);
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, formatTime };
}
