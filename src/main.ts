import './style.css';
import { audio } from './audio';
import { Game } from './game';
import { hasTiles, installTileset, toggleSkin } from './tiles/tileset';

installTileset();

const game = new Game();
game.init();

declare global {
  interface Window {
    toggleSkill: (skill: 'dash' | 'kick') => void;
  }
}
window.toggleSkill = (skill) => game.toggleSkill(skill);

let touchStartX = 0;
let touchStartY = 0;
let interactionStartTarget: HTMLElement | null = null;
const SWIPE_THRESHOLD = 30;

const handleTouchStart = (e: TouchEvent) => {
  audio.unlock();
  touchStartX = e.changedTouches[0].screenX;
  touchStartY = e.changedTouches[0].screenY;
  interactionStartTarget = e.target as HTMLElement;
};

const handleTouchEnd = (e: TouchEvent) => {
  audio.unlock(); // iOS Safari only allows audio to start on touchend, not touchstart
  let target = interactionStartTarget || (e.target as HTMLElement);
  if (target && target.nodeType === 3) target = target.parentNode as HTMLElement;
  if (target && target.closest && (target.closest('#ascent-title') || target.closest('.interactive'))) return;
  const touchEndX = e.changedTouches[0].screenX;
  const touchEndY = e.changedTouches[0].screenY;
  
  const dx = touchEndX - touchStartX;
  const dy = touchEndY - touchStartY;
  
  if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) {
    game.handleInput('wait');
    return;
  }
  
  if (Math.abs(dx) > Math.abs(dy)) {
    if (dx > SWIPE_THRESHOLD) game.handleInput('right');
    else if (dx < -SWIPE_THRESHOLD) game.handleInput('left');
  } else {
    if (dy > SWIPE_THRESHOLD) game.handleInput('down');
    else if (dy < -SWIPE_THRESHOLD) game.handleInput('up');
  }
};

const handleKeyDown = (e: KeyboardEvent) => {
  audio.unlock();
  if (e.key === 'ArrowUp' || e.key === 'w') game.handleInput('up');
  else if (e.key === 'ArrowDown' || e.key === 's') game.handleInput('down');
  else if (e.key === 'ArrowLeft' || e.key === 'a') game.handleInput('left');
  else if (e.key === 'ArrowRight' || e.key === 'd') game.handleInput('right');
  else if (e.key === 'Enter' || e.key === ' ') game.handleInput('wait');
  
  // T: switch between the ASCII and pixel tileset
  if ((e.key === 't' || e.key === 'T') && hasTiles()) { toggleSkin(); game.render(); }
  // M: toggle music
  if (e.key === 'm' || e.key === 'M') { audio.toggleMusic(); game.render(); }

  // Quick Hotkeys
  if (e.key === '1') game.toggleSkill('pickaxe' as any); // If we add pickaxe active
  if (e.key === '2') game.toggleSkill('potion' as any);
  if (e.key === '3') game.toggleSkill('dash');
  if (e.key === '4') game.toggleSkill('kick');
};

let isDragging = false;
const handleMouseDown = (e: MouseEvent) => {
  audio.unlock();
  isDragging = true;
  touchStartX = e.screenX;
  touchStartY = e.screenY;
  interactionStartTarget = e.target as HTMLElement;
};

const handleMouseUp = (e: MouseEvent) => {
  let target = interactionStartTarget || (e.target as HTMLElement);
  if (target && target.nodeType === 3) target = target.parentNode as HTMLElement;
  if (target && target.closest && (target.closest('#ascent-title') || target.closest('.interactive'))) return;
  if (!isDragging) return;
  isDragging = false;
  
  const dx = e.screenX - touchStartX;
  const dy = e.screenY - touchStartY;
  
  if (Math.abs(dx) < SWIPE_THRESHOLD && Math.abs(dy) < SWIPE_THRESHOLD) {
    game.handleInput('wait');
    return;
  }
  
  if (Math.abs(dx) > Math.abs(dy)) {
    if (dx > SWIPE_THRESHOLD) game.handleInput('right');
    else if (dx < -SWIPE_THRESHOLD) game.handleInput('left');
  } else {
    if (dy > SWIPE_THRESHOLD) game.handleInput('down');
    else if (dy < -SWIPE_THRESHOLD) game.handleInput('up');
  }
};

window.addEventListener('touchstart', handleTouchStart, { passive: false });
window.addEventListener('touchend', handleTouchEnd);
window.addEventListener('keydown', handleKeyDown);
window.addEventListener('mousedown', handleMouseDown);
window.addEventListener('mouseup', handleMouseUp);

window.addEventListener('resize', () => game.handleResize());
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    game.destroy();
    audio.destroy();
    window.removeEventListener('touchstart', handleTouchStart);
    window.removeEventListener('touchend', handleTouchEnd);
    window.removeEventListener('keydown', handleKeyDown);
    window.removeEventListener('mousedown', handleMouseDown);
    window.removeEventListener('mouseup', handleMouseUp);
  });
}
