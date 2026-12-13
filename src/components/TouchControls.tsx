import { useRef, useState } from 'react';
import type { GameEngine } from '../game/engine';
import type { WeaponId } from '../game/weapons';
import { WEAPONS } from '../game/weapons';

interface Props {
  engine: GameEngine;
  visible: boolean;
  weaponId: WeaponId;
}

const STICK_RADIUS = 54;

export function TouchControls({ engine, visible, weaponId }: Props) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stickPointer = useRef<number | null>(null);
  const stickCenter = useRef({ x: 0, y: 0 });
  const lookPointer = useRef<number | null>(null);
  const lookLast = useRef({ x: 0, y: 0 });
  const [firing, setFiring] = useState(false);
  const [aiming, setAiming] = useState(false);

  if (!visible) return null;

  const stickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    stickCenter.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    stickPointer.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    moveStick(e.clientX, e.clientY);
  };

  const moveStick = (cx: number, cy: number) => {
    let dx = cx - stickCenter.current.x;
    let dy = cy - stickCenter.current.y;
    const len = Math.hypot(dx, dy);
    const max = STICK_RADIUS;
    if (len > max) {
      dx = (dx / len) * max;
      dy = (dy / len) * max;
    }
    setKnob({ x: dx, y: dy });
    engine.setStick(dx / max, -dy / max);
  };

  const stickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointer.current !== e.pointerId) return;
    e.preventDefault();
    moveStick(e.clientX, e.clientY);
  };

  const stickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointer.current !== e.pointerId) return;
    stickPointer.current = null;
    setKnob({ x: 0, y: 0 });
    engine.setStick(0, 0);
  };

  const lookDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointer.current !== null) return;
    lookPointer.current = e.pointerId;
    lookLast.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  const lookMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointer.current !== e.pointerId) return;
    const dx = e.clientX - lookLast.current.x;
    const dy = e.clientY - lookLast.current.y;
    lookLast.current = { x: e.clientX, y: e.clientY };
    engine.look(dx, dy);
  };

  const lookUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (lookPointer.current !== e.pointerId) return;
    lookPointer.current = null;
  };

  const fireDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    engine.setTrigger(true);
    setFiring(true);
  };

  const fireUp = () => {
    engine.setTrigger(false);
    setFiring(false);
  };

  const aimDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engine.setAim(true);
    setAiming(true);
  };

  const aimUp = () => {
    engine.setAim(false);
    setAiming(false);
  };

  return (
    <div className="touch-ui">
      <div
        className="look-layer"
        onPointerDown={lookDown}
        onPointerMove={lookMove}
        onPointerUp={lookUp}
        onPointerCancel={lookUp}
      />

      <div className="t-top">
        <button className="t-btn" onClick={() => engine.cycleWeapon()}>
          ⇄ {WEAPONS[weaponId].short}
        </button>
        <button className="t-btn" onClick={() => engine.startReload()}>
          RELOAD
        </button>
      </div>

      <div
        className="t-stick"
        onPointerDown={stickDown}
        onPointerMove={stickMove}
        onPointerUp={stickUp}
        onPointerCancel={stickUp}
      >
        <div className="t-stick-ring" />
        <div className="t-stick-knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>

      <div className="t-right">
        <button className="t-btn t-small" onClick={() => engine.toggleCrouch()}>
          CROUCH
        </button>
        <button className="t-btn t-small" onPointerDown={(e) => { e.preventDefault(); engine.jump(); }}>
          JUMP
        </button>
        <button
          className={`t-btn t-small t-aim ${aiming ? 't-aim-on' : ''}`}
          onPointerDown={aimDown}
          onPointerUp={aimUp}
          onPointerCancel={aimUp}
          onPointerLeave={aimUp}
        >
          AIM
        </button>
        <button
          className={`t-fire ${firing ? 't-fire-on' : ''}`}
          onPointerDown={fireDown}
          onPointerUp={fireUp}
          onPointerCancel={fireUp}
          onPointerLeave={fireUp}
        >
          FIRE
        </button>
      </div>
    </div>
  );
}
