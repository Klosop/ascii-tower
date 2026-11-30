import { audio } from './audio';
import { entityTile, getSkin, hasTiles, icon, overlayTile, pixelOn, tileCell, tileOverlay, toggleSkin } from './tiles/tileset';

type EntityType = 'player' | 'enemy' | 'gold' | 'chest' | 'fire' | 'wall' | 'boulder' | 'empty' | 'corpse' | 'explosion' | 'particle' | 'footprint' | 'floating_text' | 'projectile' | 'warning' | 'safe_floor' | 'safe_wall' | 'merchant';
type GameMode = 'timer' | 'turn';
type GameState = 'main_menu' | 'playing' | 'dead' | 'dying' | 'exit' | 'bestiary' | 'options_menu' | 'dev_menu' | 'shop_menu' | 'stats_menu' | 'inv_menu' | 'merchant';

export interface Entity {
  x: number;
  y: number; // Y is world coordinate. Higher Y = higher up the tower
  type: EntityType;
  char: string;
  hp?: number;
  maxHp?: number;
  damage?: number;
  subType?: 'base' | 'archer' | 'runner' | 'brute' | 'shaman' | 'purple';
  lastDamageTime?: number;
  spawnTime?: number;
  stunnedTurns?: number;
  dx?: number;
  dy?: number;
  color?: string;
  text?: string;
  prepareToShoot?: boolean;
  lightningTarget?: {x: number, y: number};
  cooldown?: number;
  looted?: boolean;
}

export class Game {
  private width = 11;
  private visibleRows = 20;

  private updateVisibleRows() {
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const fontSizeVw = 0.045 * vw; // 4.5vw
    const fontSizeVh = 0.040 * vh; // 4vh
    const fontSize = Math.min(fontSizeVw, fontSizeVh); // matches CSS min(4.5vw, 4vh)

    const rowHeight = fontSize * 1.1; // matches CSS line-height 1.1
    const maxRows = Math.floor(vh / rowHeight);

    // Subtract 8 rows to account for the UI
    this.visibleRows = Math.max(10, maxRows - 8);
  }
  private entities: Entity[] = [];
  private player: Entity;

  private worldHeight = 0;
  private cameraY = 0;

  private score = 0;

  private highScore = parseInt(localStorage.getItem('ascent_highscore') || '0');
  private isNewRecord = false;
  private gold = 0;
  private emeralds = parseInt(localStorage.getItem('ascent_emeralds') || '0');
  private runEmeralds = 0;
  private maxHp = 30;
  private hp = 30;

  private fireY = -3;
  private turnTimer = 10000; // 10 seconds per tick in Timer Mode
  private lastTurnTime = 0;
  private lastFireCatchupTime = 0;
  private lastWallRow = 0;
  private inventory: { item: string, count: number }[] = [];
  private equipment: { item: string, count: number }[] = [];
  private invTab: 'Items' | 'Equipment' = 'Items';
  private statsTab: 'Stats' | 'Upgrades' = 'Stats';
  public activeSkill: 'dash' | 'kick' | null = null;
  public dashCooldown = 0;
  public kickCooldown = 0;
  private upgrades = {
    maxHp: parseInt(localStorage.getItem('ascent_upgrades_maxHp') || '0'),
    baseDmg: parseInt(localStorage.getItem('ascent_upgrades_baseDmg') || '0')
  };

  private gameState: GameState = 'main_menu';
  private menuSelection = 0;
  private shopCategory: string | null = null;
  private gameMode: GameMode = 'timer';
  private turnsTaken = 0;
  private maxTurnsForFire = 3;
  private lastDamageTime = 0;

  private highestY = 0;
  private deathCause: 'fire' | 'enemy' = 'fire';
  public bloodySteps: number = 0;
  private wasInSafeZone = false;

  private getFireProximity(): number {
    const dist = Math.max(0, this.player.y - this.fireY);
    return Math.max(0, Math.min(1, 1 - dist / 10));
  }

  private syncMusic(): void {
    if (this.gameState === 'dead' || this.gameState === 'dying' || this.gameState === 'exit') {
      audio.setMusicState('silent');
    } else if (this.gameState === 'main_menu' || this.gameState === 'bestiary' || this.gameState === 'options_menu' || this.gameState === 'dev_menu') {
      audio.setMusicState('menu');
    } else if (this.gameState === 'shop_menu' || this.gameState === 'merchant') {
      audio.setMusicState('safe');
    } else {
      const inSafe = this.entities.some(e => e.x === this.player.x && e.y === this.player.y && e.type === 'safe_floor');
      if (inSafe) audio.setMusicState('safe');
      else audio.setMusicState('dungeon', this.getFireProximity());
    }
  }

  constructor() {
    this.player = { x: 5, y: 0, type: 'player', char: '@', hp: this.maxHp };
    // DO NOT push entities or init game yet, wait for start
  }

  private rafId: number = 0;

  public init() {
    this.render();
    window.addEventListener('dev_menu', () => {
       if (this.gameState === 'main_menu') {
           audio.unlock();
           audio.playMenuSelect();
           this.gameState = 'dev_menu';
           this.menuSelection = 0;
           this.syncMusic();
           this.render();
       }
    });
    window.addEventListener('menu_hover', ((e: CustomEvent) => {
       if (this.menuSelection !== e.detail) {
           this.menuSelection = e.detail;
           audio.playMenuMove();
           this.render();
       }
    }) as EventListener);
    window.addEventListener('menu_click', ((e: CustomEvent) => {
       audio.unlock();
       this.menuSelection = e.detail;
       this.handleInput('wait');
    }) as EventListener);

    (window as any).openStats = () => {
       if (this.gameState === 'playing') {
           audio.unlock();
           audio.playMenuSelect();
           this.gameState = 'stats_menu';
           this.menuSelection = 0;
           this.render();
       }
    };

    (window as any).openInv = () => {
       if (this.gameState === 'playing') {
           audio.unlock();
           audio.playMenuSelect();
           this.gameState = 'inv_menu';
           this.menuSelection = 0;
           this.render();
       }
    };
    this.rafId = requestAnimationFrame(this.updateLoop);
  }

  public destroy() {
    cancelAnimationFrame(this.rafId);
  }

  private startGame() {
    this.gameState = 'playing';
    this.player = { x: Math.floor(this.width / 2), y: 0, type: 'player', char: '@', hp: this.maxHp };
    this.entities = [this.player];
    this.cameraY = 0;
    this.worldHeight = 0;
    this.score = 0;
    this.isNewRecord = false;
    this.score = 0;
    this.gold = 0;
    this.runEmeralds = 0;
    // emeralds persist!
    this.hp = this.maxHp;
    this.fireY = -3;
    this.turnsTaken = 0;
    this.bloodySteps = 0;
    this.turnTimer = 10000; // Restored to 10 seconds
    this.lastWallRow = 0;
    this.wasInSafeZone = false;

    this.generateWorldTo(this.cameraY + this.visibleRows + 5);
    this.syncMusic();
    this.render();
  }

  public handleResize() {
    this.updateVisibleRows();
    this.render();
  }

  public toggleSkill(skill: 'dash' | 'kick') {
      audio.unlock();
      if (this.activeSkill === skill) this.activeSkill = null;
      else this.activeSkill = skill;
      audio.playMenuSelect();
      this.render();
  }

  private generateWorldTo(targetY: number) {
    while (this.worldHeight < targetY) {
      this.worldHeight++;

      const cycleY = this.worldHeight % 100;
      const isSafeZoneRow = this.worldHeight >= 100 && cycleY >= 0 && cycleY <= 5;

      if (isSafeZoneRow) {
         for (let x = 0; x < this.width; x++) {
            if (cycleY === 0 || cycleY === 5) {
               if (x === 2 || x === 3 || x === 7 || x === 8) this.entities.push({ x, y: this.worldHeight, type: 'safe_floor', char: '.' });
               else this.entities.push({ x, y: this.worldHeight, type: 'safe_wall', char: '#' });
            } else if (cycleY >= 1 && cycleY <= 4) {
               if (x === 0 || x === this.width - 1) {
                  this.entities.push({ x, y: this.worldHeight, type: 'safe_wall', char: '#' });
               } else {
                  this.entities.push({ x, y: this.worldHeight, type: 'safe_floor', char: '.' });
                  if (cycleY === 4 && x === Math.floor(this.width / 2)) {
                      this.entities.push({ x, y: this.worldHeight, type: 'merchant', char: 'M' });
                  }
               }
            }
         }
         continue; // Skip boulders, chests, enemies
      }

      // Spawn exactly 1 chest every 15 rows
      let chestX = -1;
      let isPurpleChest = false;
      if (this.worldHeight > 0 && this.worldHeight % 15 === 0) {
        isPurpleChest = Math.random() < 0.2; // 20% chance
        if (isPurpleChest) {
           if (this.player.x < this.width / 2) {
              chestX = this.width - 1 - Math.floor(Math.random() * 2); // Far right edge
           } else {
              chestX = Math.floor(Math.random() * 2); // Far left edge
           }
        } else {
           chestX = Math.floor(Math.random() * this.width);
        }
      }

      // Obstacle Generation
      let obstacleStart = -1;
      let obstacleLen = 0;
      let isBoulder = false;

      const isNearSafeZone = this.worldHeight > 0 && (cycleY >= 95 || cycleY <= 11);

      if (!isNearSafeZone && this.worldHeight >= 5) {
        const obsRoll = Math.random();

        // Ensure at least 2 clear rows vertically between wall clusters
        const canSpawnWall = this.worldHeight - this.lastWallRow >= 3;

        if (obsRoll < 0.20) {
          isBoulder = true;
          obstacleLen = 1;
          obstacleStart = Math.floor(Math.random() * this.width);
        } else if (canSpawnWall && obsRoll < 0.40) {
          obstacleLen = Math.floor(Math.random() * 3) + 2; // Walls can be 2, 3, or 4 blocks wide
          obstacleStart = Math.floor(Math.random() * (this.width - obstacleLen + 1));
          this.lastWallRow = this.worldHeight;
        }
      }

      for (let x = 0; x < this.width; x++) {
        if (x === chestX) {
          if (isPurpleChest) {
             this.entities.push({ x, y: this.worldHeight, type: 'chest', subType: 'purple', char: '▣', looted: false });
          } else {
             this.entities.push({ x, y: this.worldHeight, type: 'chest', char: '⊟', looted: false });
          }
          continue;
        }

        // Check if this tile is part of our row's obstacle
        if (x >= obstacleStart && x < obstacleStart + obstacleLen) {
          if (isBoulder) {
            this.entities.push({ x, y: this.worldHeight, type: 'boulder', char: '⬤' });
          } else {
            this.entities.push({ x, y: this.worldHeight, type: 'wall', char: '#' });
          }
          continue;
        }

        const rand = Math.random();
        const isOffScreen = this.worldHeight >= this.cameraY + this.visibleRows;

        const skipEnemies = cycleY <= 33;

        // Enemies only spawn off-screen
        if (!skipEnemies && isOffScreen && rand < 0.08) {
          const currentEnemies = this.entities.filter(e => e.type === 'enemy');
          if (currentEnemies.length < 5) {
            let tooClose = false;
            for (const e of currentEnemies) {
              const dist = Math.abs(e.x - x) + Math.abs(e.y - this.worldHeight);
              if (dist < 3) {
                tooClose = true;
                break;
              }
            }
            if (!tooClose) {
              let subType: Entity['subType'] = 'base';
              let char = 'g';
              let hp = 1;
              let damage = 1;

              if (this.worldHeight < 100) {
                 // Goblins only
              } else if (this.worldHeight < 200) {
                 // Goblins, Archers, Runners
                 const enemyRoll = Math.random();
                 if (enemyRoll < 0.25) { subType = 'archer'; char = 'a'; }
                 else if (enemyRoll < 0.5) { subType = 'runner'; char = 'r'; }
              } else {
                 // All enemies
                 const enemyRoll = Math.random();
                 if (enemyRoll < 0.2) { subType = 'archer'; char = 'a'; }
                 else if (enemyRoll < 0.4) { subType = 'runner'; char = 'r'; }
                 else if (enemyRoll < 0.55) {
                   const bruteCount = currentEnemies.filter(e => e.subType === 'brute').length;
                   if (bruteCount < 2) {
                     subType = 'brute'; char = 'B'; hp = 3; damage = 2;
                   }
                 } else if (enemyRoll < 0.7) {
                   const shamanCount = currentEnemies.filter(e => e.subType === 'shaman').length;
                   if (shamanCount < 1) {
                     subType = 'shaman'; char = 'S';
                   }
                 }
              }

              const scale = Math.floor(Math.max(0, this.worldHeight - 200) / 100);
              hp += scale;

              this.entities.push({ x, y: this.worldHeight, type: 'enemy', char, subType, hp, maxHp: hp, damage });
            }
          }
        }
      }
    }
  }

  private getEnemyScore(subType?: string): number {
    switch(subType) {
      case 'archer': return 15;
      case 'runner': return 15;
      case 'shaman': return 40;
      case 'brute': return 50;
      default: return 10;
    }
  }

  private getEnemyGold(subType?: string): number {
    switch(subType) {
      case 'archer': return Math.floor(Math.random() * 3) + 1;
      case 'runner': return Math.floor(Math.random() * 2) + 1;
      case 'shaman': return Math.floor(Math.random() * 3) + 3;
      case 'brute': return Math.floor(Math.random() * 4) + 3;
      default: return Math.floor(Math.random() * 2) + 1;
    }
  }

  private getEntityAt(x: number, y: number): Entity | undefined {
    const ents = this.entities.filter(e => e.x === x && e.y === y && e !== this.player);
    return ents.slice().reverse().find(e => e.type !== 'corpse' && e.type !== 'explosion') || ents[ents.length - 1];
  }

  public handleInput(dir: string, actionModifier?: 'dash' | 'kick') {
    audio.unlock();
    if (this.gameState === 'merchant') return;

    if (this.gameState === 'main_menu') {
      const prevSel = this.menuSelection;
      if (dir === 'up') this.menuSelection = Math.max(0, this.menuSelection - 1);
      else if (dir === 'down') this.menuSelection = Math.min(3, this.menuSelection + 1);
      else if (dir === 'right' || dir === 'wait') {
        audio.playMenuSelect();
        if (this.menuSelection === 0) {
          this.startGame();
        } else if (this.menuSelection === 1) {
          this.gameState = 'bestiary';
        } else if (this.menuSelection === 2) {
          this.gameState = 'options_menu';
          this.menuSelection = 0;
        } else if (this.menuSelection === 3) {
          this.gameState = 'exit';
        }
        this.syncMusic();
      }
      if (this.menuSelection !== prevSel && (dir === 'up' || dir === 'down')) audio.playMenuMove();
      this.render();
      return;
    }

    if (this.gameState === 'bestiary') {
      if (dir === 'wait') {
        audio.playMenuSelect();
        this.gameState = 'main_menu';
        this.menuSelection = 1;
        this.syncMusic();
      }
      this.render();
      return;
    }

    if (this.gameState === 'dev_menu') {
      const prevSel = this.menuSelection;
      if (dir === 'up') this.menuSelection = Math.max(0, this.menuSelection - 1);
      else if (dir === 'down') this.menuSelection = Math.min(3, this.menuSelection + 1);
      else if (dir === 'right' || dir === 'wait') {
         audio.playMenuSelect();
         if (this.menuSelection === 0) {
            this.startGame();
            const nextSafeZone = Math.ceil((this.player.y + 1) / 100) * 100;
            this.player.y = nextSafeZone + 2; // Center of the safe zone room
            this.player.x = Math.floor(this.width / 2);
            this.cameraY = Math.max(0, this.player.y - 4);
            this.fireY = nextSafeZone - 5;
            this.generateWorldTo(this.cameraY + this.visibleRows + 5);
            this.gold += 10000;
            this.syncMusic();
        } else if (this.menuSelection === 1) {
           this.emeralds += 1000;
           audio.playEmeraldPickup();
        } else if (this.menuSelection === 2) {
           this.emeralds = 0;
           this.highScore = 0;
           localStorage.setItem('ascent_highscore', '0');
           localStorage.setItem('ascent_emeralds', '0');
        } else if (this.menuSelection === 3) {
           this.gameState = 'main_menu';
           this.menuSelection = 0;
           this.syncMusic();
        }
      }
      if (this.menuSelection !== prevSel && (dir === 'up' || dir === 'down')) audio.playMenuMove();
      this.render();
      return;
    }

    if (this.gameState === 'shop_menu') {
      if (!this.shopCategory) {
        const prevSel = this.menuSelection;
        if (dir === 'up') this.menuSelection = Math.max(0, this.menuSelection - 1);
        else if (dir === 'down') this.menuSelection = Math.min(4, this.menuSelection + 1);
        else if (dir === 'right' || dir === 'wait') {
           audio.playMenuSelect();
           if (this.menuSelection === 4) {
             this.gameState = 'playing';
             this.syncMusic();
           } else {
             const categories = ['Items', 'Equipment', 'Training', 'Upgrades'];
             this.shopCategory = categories[this.menuSelection];
             this.menuSelection = 0;
           }
        }
        if (this.menuSelection !== prevSel && (dir === 'up' || dir === 'down')) audio.playMenuMove();
      } else {
        const prevSel = this.menuSelection;
        if (dir === 'up') this.menuSelection = Math.max(0, this.menuSelection - 1);
        else if (dir === 'down') this.menuSelection = Math.min(2, this.menuSelection + 1);
        else if (dir === 'left') {
            audio.playMenuSelect();
            const categories = ['Items', 'Equipment', 'Training', 'Upgrades'];
            this.menuSelection = categories.indexOf(this.shopCategory);
            this.shopCategory = null;
        } else if (dir === 'right' || dir === 'wait') {
           const idx = this.menuSelection;
           if (idx === 2) {
             audio.playMenuSelect();
             const categories = ['Items', 'Equipment', 'Training', 'Upgrades'];
             this.menuSelection = categories.indexOf(this.shopCategory);
             this.shopCategory = null;
           } else {
             // Buy item logic
             const isMeta = this.shopCategory === 'Upgrades';
             const cost = 50; // Placeholder
             if (isMeta) {
               if (this.emeralds >= cost) {
                 this.emeralds -= cost;
                 localStorage.setItem('ascent_emeralds', this.emeralds.toString());
                 this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: 'Upgraded!', color: '#50C878', spawnTime: performance.now() });
                 audio.playShopBuy();
               } else {
                 this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: 'Not enough emeralds!', color: '#ff3333', spawnTime: performance.now() });
                 audio.playShopError();
               }
             } else {
               if (this.gold >= cost) {
                 this.gold -= cost;
                 this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: 'Bought!', color: '#d4af37', spawnTime: performance.now() });
                 audio.playShopBuy();
               } else {
                 this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: 'Not enough gold!', color: '#ff3333', spawnTime: performance.now() });
                 audio.playShopError();
               }
             }
           }
        }
        if (this.menuSelection !== prevSel && (dir === 'up' || dir === 'down')) audio.playMenuMove();
      }
      this.render();
      return;
    }

    if (this.gameState === 'stats_menu') {
       if (dir === 'left' || dir === 'right') {
          this.statsTab = this.statsTab === 'Stats' ? 'Upgrades' : 'Stats';
          audio.playMenuMove();
       } else if (dir === 'wait') {
          audio.playMenuSelect();
          this.gameState = 'playing';
       }
      this.render();
      return;
    }

    if (this.gameState === 'inv_menu') {
       const activeList = this.invTab === 'Items' ? this.inventory : this.equipment;
       const prevSel = this.menuSelection;
       if (dir === 'left' || dir === 'right') {
          this.invTab = this.invTab === 'Items' ? 'Equipment' : 'Items';
          this.menuSelection = 0;
          audio.playMenuMove();
       } else if (dir === 'up') {
          this.menuSelection = Math.max(0, this.menuSelection - 1);
          if (this.menuSelection !== prevSel) audio.playMenuMove();
       } else if (dir === 'down') {
          this.menuSelection = Math.min(activeList.length, this.menuSelection + 1);
          if (this.menuSelection !== prevSel) audio.playMenuMove();
       } else if (dir === 'wait') {
          if (this.menuSelection === activeList.length) {
             audio.playMenuSelect();
             this.gameState = 'playing';
          } else if (activeList.length > 0) {
             const invEntry = activeList[this.menuSelection];
             if (this.invTab === 'Items' && invEntry.item === 'HP Potion') {
                this.hp = Math.min(this.maxHp, this.hp + 5);
                invEntry.count--;
                if (invEntry.count <= 0) {
                   activeList.splice(this.menuSelection, 1);
                }
                this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: '+5 HP', color: '#00ff00', spawnTime: performance.now() });
                audio.playPotionHeal();
             }
             if (this.menuSelection >= activeList.length) this.menuSelection = Math.max(0, activeList.length);
          }
       }
       this.render();
       return;
    }

    if (this.gameState === 'options_menu') {
      const prevSel = this.menuSelection;
      if (dir === 'up') this.menuSelection = Math.max(0, this.menuSelection - 1);
      else if (dir === 'down') this.menuSelection = Math.min(4, this.menuSelection + 1);
      else if (this.menuSelection === 0 && (dir === 'left' || dir === 'right' || dir === 'wait')) {
        this.gameMode = this.gameMode === 'timer' ? 'turn' : 'timer';
        audio.playMenuSelect();
      } else if (this.menuSelection === 1 && (dir === 'left' || dir === 'right' || dir === 'wait')) {
        if (hasTiles()) toggleSkin();
        audio.playMenuSelect();
      } else if (this.menuSelection === 2 && (dir === 'left' || dir === 'right' || dir === 'wait')) {
        audio.toggleMusic();
        audio.playMenuSelect();
      } else if (this.menuSelection === 3 && (dir === 'left' || dir === 'right' || dir === 'wait')) {
        audio.toggleSfx();
        audio.playMenuSelect();
      } else if (this.menuSelection === 4 && (dir === 'right' || dir === 'wait')) {
        audio.playMenuSelect();
        this.gameState = 'main_menu';
        this.menuSelection = 1;
        this.syncMusic();
      }
      if (this.menuSelection !== prevSel && (dir === 'up' || dir === 'down')) audio.playMenuMove();
      this.render();
      return;
    }

    if (this.gameState === 'dying') return;

    if (this.gameState === 'dead') {
      if (dir !== 'wait') {
        audio.playMenuSelect();
        this.gameState = 'main_menu';
        this.menuSelection = 0;
        this.syncMusic();
        this.render();
      }
      return;
    }

    if (this.gameMode === 'timer' && dir === 'wait') {
       // Wait input in timer mode does nothing since idle time handles it
       return;
    }

    let modifier = actionModifier || this.activeSkill || undefined;
    this.activeSkill = null; // Consume active skill state

    this.executePlayerMove(dir, modifier);
    this.advanceEnemies();

    const safeZoneStart = this.player.y - (this.player.y % 100);
    const inSafeZone = this.entities.some(e => e.x === this.player.x && e.y === this.player.y && e.type === 'safe_floor');
    const isFullyInsideSafeZone = inSafeZone && this.player.y > safeZoneStart;

    if (!isFullyInsideSafeZone) {
      this.turnsTaken++;
      if (this.turnsTaken % this.maxTurnsForFire === 0) {
        this.fireY++;
        if (inSafeZone && this.fireY > safeZoneStart - 1) {
           this.fireY = safeZoneStart - 1;
        }
        audio.playFireTick(this.getFireProximity());

        const engulfed = this.entities.filter(e => e.type === 'enemy' && e.y <= this.fireY);
        if (engulfed.length > 0) audio.playEnemyDeath();
        engulfed.forEach(e => {
             this.score += this.getEnemyScore(e.subType);
             const gold = this.getEnemyGold(e.subType);
             this.gold += gold;
             this.entities.push({ x: e.x, y: e.y, type: 'explosion', char: '*', spawnTime: performance.now() });
             this.entities.push({ x: e.x, y: e.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
        });

        this.entities = this.entities.filter(e => {
           if (e === this.player || e.type === 'explosion' || e.type === 'floating_text') return true;
           if (e.type === 'enemy' && e.y <= this.fireY) return false;
           return e.y >= this.fireY;
        });

        if (this.player.y <= this.fireY) this.takeDamage(2, 'fire');
      }
    }

    if (this.gameMode === 'timer') {
      // The timer keeps ticking independently of player turns
    }

    this.syncMusic();
    this.render();
  }

  private executePlayerMove(dir: string, actionModifier?: 'dash' | 'kick') {
    let targetX = this.player.x;
    let targetY = this.player.y;

    let dx = 0, dy = 0;
    if (dir === 'up') dy = 1;
    else if (dir === 'down') dy = -1;
    else if (dir === 'left') dx = -1;
    else if (dir === 'right') dx = 1;

    if (actionModifier === 'kick' && this.kickCooldown === 0 && dir !== 'wait') {
        let kickedEnemy: any = undefined;
        let kickTargetX = this.player.x;
        let kickTargetY = this.player.y;

        for (let i = 1; i <= 2; i++) {
            kickTargetX += dx;
            kickTargetY += dy;
            const ent = this.entities.find(e => e.x === kickTargetX && e.y === kickTargetY && (e.type === 'wall' || e.type === 'boulder' || e.type === 'enemy' || e.type === 'safe_wall' || e.type === 'chest'));
            if (ent) {
                if (ent.type === 'enemy') {
                    kickedEnemy = ent;
                }
                break;
            }
        }

        this.kickCooldown = 5;

        if (kickedEnemy) {
            let actualPush = 0;
            let hitWall = false;
            let pushBlock: any = undefined;
            let pushX = kickedEnemy.x;
            let pushY = kickedEnemy.y;

            for (let i = 1; i <= 3; i++) {
                const nextX = pushX + dx;
                const nextY = pushY + dy;
                pushBlock = this.entities.find(e => e.x === nextX && e.y === nextY && (e.type === 'wall' || e.type === 'boulder' || e.type === 'enemy' || e.type === 'safe_wall' || e.type === 'chest'));
                if (pushBlock || nextX < 0 || nextX >= this.width || nextY < this.cameraY) {
                    hitWall = true;
                    break;
                }
                pushX = nextX;
                pushY = nextY;
                actualPush = i;
            }

            if (actualPush > 0) {
                kickedEnemy.x = pushX;
                kickedEnemy.y = pushY;
                this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'floating_text', char: '', text: 'KICK!', color: '#ff8800', spawnTime: performance.now() });
                kickedEnemy.stunnedTurns = 1;
                audio.playKick();
            } else {
                this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'floating_text', char: '', text: 'BLOCKED', color: '#888888', spawnTime: performance.now() });
                audio.playBlocked();
            }

            if (hitWall) {
                const dmg = 2;
                kickedEnemy.hp = (kickedEnemy.hp || 1) - dmg;
                kickedEnemy.lastDamageTime = performance.now();
                this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'floating_text', char: '', text: `-${dmg}`, color: '#ff3333', spawnTime: performance.now() });
                audio.playAttackHit();

                if (pushBlock && pushBlock.type === 'enemy') {
                    pushBlock.hp = (pushBlock.hp || 1) - dmg;
                    pushBlock.lastDamageTime = performance.now();
                    this.entities.push({ x: pushBlock.x, y: pushBlock.y, type: 'floating_text', char: '', text: `-${dmg}`, color: '#ff3333', spawnTime: performance.now() });
                    if (pushBlock.hp <= 0) {
                        audio.playEnemyDeath();
                        this.score += this.getEnemyScore(pushBlock.subType);
                        const gold = this.getEnemyGold(pushBlock.subType);
                        this.gold += gold;
                        const enemyIndex = this.entities.indexOf(pushBlock);
                        if (enemyIndex > -1) this.entities.splice(enemyIndex, 1);
                        this.entities.push({ x: pushBlock.x, y: pushBlock.y, type: 'corpse', char: '%' });
                        this.entities.push({ x: pushBlock.x, y: pushBlock.y, type: 'explosion', char: '*', spawnTime: performance.now() });
                        this.entities.push({ x: pushBlock.x, y: pushBlock.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
                        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
                        for (const [pDx, pDy] of dirs) {
                           if (Math.random() < 0.7) {
                              this.entities.push({ x: pushBlock.x + pDx, y: pushBlock.y + pDy, type: 'particle', char: ['/','\\','-','|','`',',','\''][Math.floor(Math.random()*7)], dx: pDx, dy: pDy, color: '#aa0000', spawnTime: performance.now() });
                           }
                        }
                    }
                }

                if (kickedEnemy.hp <= 0) {
                    audio.playEnemyDeath();
                    this.score += this.getEnemyScore(kickedEnemy.subType);
                    const gold = this.getEnemyGold(kickedEnemy.subType);
                    this.gold += gold;
                    const enemyIndex = this.entities.indexOf(kickedEnemy);
                    if (enemyIndex > -1) this.entities.splice(enemyIndex, 1);
                    this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'corpse', char: '%' });
                    this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'explosion', char: '*', spawnTime: performance.now() });
                    this.entities.push({ x: kickedEnemy.x, y: kickedEnemy.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
                    const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
                    for (const [pDx, pDy] of dirs) {
                       if (Math.random() < 0.7) {
                          this.entities.push({ x: kickedEnemy.x + pDx, y: kickedEnemy.y + pDy, type: 'particle', char: ['/','\\','-','|','`',',','\''][Math.floor(Math.random()*7)], dx: pDx, dy: pDy, color: '#aa0000', spawnTime: performance.now() });
                       }
                    }
                }
            }
            return;
        } else {
            audio.playBlocked();
            return;
        }
    } else if (actionModifier === 'dash' && this.dashCooldown === 0 && dir !== 'wait') {
       let actualDist = 0;
       let hitEnemy: any = undefined;
       for (let i = 1; i <= 3; i++) {
          const checkX = this.player.x + dx * i;
          const checkY = this.player.y + dy * i;
          if (checkX < 0 || checkX >= this.width || checkY < this.cameraY) break;
          const blockEnt = this.entities.find(e => (e.type === 'wall' || e.type === 'boulder' || e.type === 'safe_wall' || e.type === 'enemy' || e.type === 'chest' || e.type === 'merchant') && e.x === checkX && e.y === checkY);
          if (blockEnt) {
              if (blockEnt.type === 'enemy') hitEnemy = blockEnt;
              break;
          }
          actualDist = i;
       }
       if (hitEnemy) {
          targetX = hitEnemy.x;
          targetY = hitEnemy.y;
          this.dashCooldown = 10;
          audio.playDash();
       } else if (actualDist > 0) {
          targetX = this.player.x + dx * actualDist;
          targetY = this.player.y + dy * actualDist;
          this.dashCooldown = 10;
          actionModifier = undefined; // Process as normal move to empty space
          audio.playDash();
       } else {
          targetX += dx;
          targetY += dy;
       }
    } else {
       targetX += dx;
       targetY += dy;
    }

    if (this.dashCooldown > 0 && actionModifier !== 'dash') this.dashCooldown--; // only dec if not just used
    if (this.kickCooldown > 0 && actionModifier !== 'kick') this.kickCooldown--;

    // Bounds
    if (targetX < 0 || targetX >= this.width) { audio.playBlocked(); return; }

    // Prevent walking off the bottom of the screen
    if (targetY < this.cameraY) { audio.playBlocked(); return; }

    if (dir !== 'wait') {
      const wallEnt = this.entities.find(e => (e.type === 'wall' || e.type === 'boulder' || e.type === 'safe_wall') && e.x === targetX && e.y === targetY);
      if (wallEnt) {
          if (wallEnt.type === 'boulder') {
              let pickaxe = this.inventory.find(i => i.item === 'Pickaxe');
              if (pickaxe && pickaxe.count > 0) {
                  pickaxe.count--;
                  const index = this.entities.indexOf(wallEnt);
                  if (index > -1) this.entities.splice(index, 1);
                  this.entities.push({ x: targetX, y: targetY, type: 'particle', char: '#', color: '#888', spawnTime: performance.now() });
                  this.entities.push({ x: targetX, y: targetY, type: 'floating_text', char: '', text: '-1 Pickaxe', color: '#aaaaaa', spawnTime: performance.now() });
                  audio.playPickaxeBreak();
                  return; // Don't move into it, just mine it
              }
          }
          audio.playBlocked();
          return; // Blocked
      }

      const enemy = this.entities.find(e => e.type === 'enemy' && e.x === targetX && e.y === targetY);
        if (enemy) {
        if (actionModifier === 'dash') {
            this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: 'DASH!', color: '#00ffff', spawnTime: performance.now() });

            const dmg = 2;
            enemy.hp = (enemy.hp || 1) - dmg;
            enemy.lastDamageTime = performance.now();
            this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: `-${dmg}`, color: '#ff3333', spawnTime: performance.now() });
            audio.playAttackHit();
            if (enemy.hp <= 0) {
                audio.playEnemyDeath();
                this.score += this.getEnemyScore(enemy.subType);
                const gold = this.getEnemyGold(enemy.subType);
                this.gold += gold;
                const enemyIndex = this.entities.indexOf(enemy);
                if (enemyIndex > -1) this.entities.splice(enemyIndex, 1);
                this.entities.push({ x: enemy.x, y: enemy.y, type: 'corpse', char: '%' });
                this.entities.push({ x: enemy.x, y: enemy.y, type: 'explosion', char: '*', spawnTime: performance.now() });
                this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
                const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
                for (const [pDx, pDy] of dirs) {
                   if (Math.random() < 0.7) {
                      this.entities.push({ x: enemy.x + pDx, y: enemy.y + pDy, type: 'particle', char: ['/','\\','-','|','`',',','\''][Math.floor(Math.random()*7)], dx: pDx, dy: pDy, color: '#aa0000', spawnTime: performance.now() });
                   }
                }
            }

            this.player.x = enemy.x - dx;
            this.player.y = enemy.y - dy;
            return;
        }

        let damage = 1;
        let isCrit = Math.random() < 0.1;
        if (isCrit) damage += 1;

        enemy.hp = (enemy.hp || 1) - damage;
        enemy.lastDamageTime = performance.now();

        const dmgText = isCrit ? `-${damage} CRIT!` : `-${damage}`;
        this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: dmgText, color: isCrit ? '#ffaa00' : '#ff3333', spawnTime: performance.now() });
        if (isCrit) audio.playCritHit();
        else audio.playAttackHit();

        if (enemy.hp <= 0) {
          audio.playEnemyDeath();
          this.score += this.getEnemyScore(enemy.subType);
          const gold = this.getEnemyGold(enemy.subType);
          this.gold += gold;
          const enemyIndex = this.entities.indexOf(enemy);
          if (enemyIndex > -1) this.entities.splice(enemyIndex, 1);
          this.entities.push({ x: targetX, y: targetY, type: 'corpse', char: '%' });
          this.entities.push({ x: targetX, y: targetY, type: 'explosion', char: '*', spawnTime: performance.now() });
          this.entities.push({ x: targetX, y: targetY, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });

          const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
          for (const [dx, dy] of dirs) {
             if (Math.random() < 0.7) {
                this.entities.push({
                  x: targetX + dx, y: targetY + dy,
                  type: 'particle', char: ['/','\\','-','|','`',',','\''][Math.floor(Math.random()*7)],
                  dx, dy, color: '#aa0000', spawnTime: performance.now()
                });
             }
          }
        } else {
          this.takeDamage(enemy.damage || 1, 'enemy');
        }
        return; // Block movement because we attacked
      }

      const merchant = this.entities.find(e => e.type === 'merchant' && e.x === targetX && e.y === targetY);
      if (merchant) {
        this.gameState = 'shop_menu';
        this.shopCategory = null;
        this.menuSelection = 0;
        audio.playMenuSelect();
        this.syncMusic();
        this.render();
        return; // Block movement
      }

      const gold = this.entities.find(e => e.type === 'gold' && e.x === targetX && e.y === targetY);
      if (gold) {
        this.gold += 1;
        this.entities = this.entities.filter(e => e !== gold);
        audio.playGoldPickup();
      }

      const chest = this.entities.find(e => e.type === 'chest' && e.x === targetX && e.y === targetY);
      if (chest) {
        if (!chest.looted) {
          if (chest.subType === 'purple') {
             const emeralds = Math.floor(Math.random() * 5) + 1;
             this.emeralds += emeralds;
             this.runEmeralds += emeralds;
             this.score += 5;
             chest.looted = true;
             this.entities.push({ x: targetX, y: targetY, type: 'floating_text', char: '', text: `+♦${emeralds}`, color: '#00ffaa', spawnTime: performance.now() });
             audio.playChestPurpleOpen();

             const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
             for (const [dx, dy] of dirs) {
                if (Math.random() < 0.8) {
                   this.entities.push({
                     x: targetX + dx, y: targetY + dy,
                     type: 'particle', char: ['♦','*','+','.'][Math.floor(Math.random()*4)],
                     dx, dy, color: '#9900ff', spawnTime: performance.now()
                   });
                }
             }
          } else {
             const coins = Math.floor(Math.random() * 6) + 5;
             this.gold += coins;
             this.score += 5;
             chest.looted = true;
             this.entities.push({ x: targetX, y: targetY, type: 'floating_text', char: '', text: `+●${coins}`, color: '#ffff00', spawnTime: performance.now() });
             audio.playChestOpen();

             if (Math.random() < 0.2) {
                let invEntry = this.inventory.find(i => i.item === 'HP Potion');
                if (invEntry) invEntry.count++;
                else this.inventory.push({ item: 'HP Potion', count: 1 });
                this.entities.push({ x: targetX, y: targetY - 1, type: 'floating_text', char: '', text: '+HP Potion', color: '#ff3333', spawnTime: performance.now() });
             }

             if (Math.random() < 0.2) {
                let invEntry = this.inventory.find(i => i.item === 'Pickaxe');
                if (invEntry) invEntry.count++;
                else this.inventory.push({ item: 'Pickaxe', count: 1 });
                this.entities.push({ x: targetX, y: targetY - 2, type: 'floating_text', char: '', text: '+Pickaxe', color: '#aaaaaa', spawnTime: performance.now() });
             }
             const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
             for (const [dx, dy] of dirs) {
                if (Math.random() < 0.8) {
                   this.entities.push({
                     x: targetX + dx, y: targetY + dy,
                     type: 'particle', char: ['*','$','o','.'][Math.floor(Math.random()*4)],
                     dx, dy, color: '#ffff00', spawnTime: performance.now()
                   });
                }
             }
          }
          return; // Block movement only on the turn it is opened
        }
        // If it is already looted, allow movement onto the chest tile
      }
    }

      const moved = targetX !== this.player.x || targetY !== this.player.y;
      this.player.x = targetX;
      this.player.y = targetY;
      if (moved) audio.playFootstep();

      const nowInSafeZone = this.entities.some(e => e.x === targetX && e.y === targetY && e.type === 'safe_floor');
      if (nowInSafeZone && !this.wasInSafeZone) {
        audio.playSafeZoneReached();
      }
      this.wasInSafeZone = nowInSafeZone;

      const corpse = this.entities.find(e => e.x === targetX && e.y === targetY && e.type === 'corpse');
      if (corpse) {
         this.bloodySteps = 4;
      } else if (this.bloodySteps > 0) {
         this.bloodySteps--;
         this.entities.push({ x: targetX, y: targetY, type: 'footprint', char: ['"','\'','`',','][Math.floor(Math.random()*4)] });
      }

      if (this.player.y > this.score) {
        this.score = this.player.y;
      }
      if (this.player.y > this.highestY) {
        this.highestY = this.player.y;
      }

      const oldCameraY = this.cameraY;

      const isTopEntrance = (this.player.y % 100) === 5 && this.player.y >= 100;
      if (!isTopEntrance && this.player.y > this.cameraY + 4) {
        this.cameraY = this.player.y - 4;
      }

      // As screen scrolls up, fire permanently claims the space left behind
      if (this.cameraY > oldCameraY) {
        this.fireY = Math.max(this.fireY, this.cameraY - 1);
        this.entities = this.entities.filter(e => e.y >= this.fireY || e === this.player);
      }

      this.generateWorldTo(this.cameraY + this.visibleRows + 5);

    if (this.player.y <= this.fireY) {
      this.takeDamage(2, 'fire'); // Burn damage if stepping into/waiting in fire
    }
  }

  private advanceProjectiles() {
    const projectiles = this.entities.filter(e => e.type === 'projectile');
    for (const p of projectiles) {
       p.x += p.dx || 0;
       p.y += p.dy || 0;
       if (p.x === this.player.x && p.y === this.player.y) {
          this.takeDamage(p.damage || 1, 'enemy');
          p.hp = 0; // mark for deletion
       } else if (this.getEntityAt(p.x, p.y)) {
          p.hp = 0; // hit a wall or something
       }
    }
    this.entities = this.entities.filter(e => e.type !== 'projectile' || e.hp !== 0);
  }

  private advanceEnemies() {
    this.advanceProjectiles();

    const playerEnt = this.getEntityAt(this.player.x, this.player.y);
    const safeZoneStart = this.player.y - (this.player.y % 100);
    const inSafeZone = playerEnt && playerEnt.type === 'safe_floor' && this.fireY < safeZoneStart;

    this.entities = this.entities.filter(e => e.type !== 'warning');
    this.entities.filter(e => e.type === 'enemy').forEach(enemy => {
      if (enemy.stunnedTurns && enemy.stunnedTurns > 0) {
          enemy.stunnedTurns--;
          return;
      }
      const moves = enemy.subType === 'runner' ? 2 : 1;
      for (let i = 0; i < moves; i++) {
        if (inSafeZone) {
            enemy.prepareToShoot = false;
            enemy.lightningTarget = undefined;
            if (Math.random() > 0.5) {
                const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
                const [dx, dy] = dirs[Math.floor(Math.random() * dirs.length)];
                const tx = enemy.x + dx;
                const ty = enemy.y + dy;
                const targetBlock = this.getEntityAt(tx, ty);
                const isSafeZoneBlock = targetBlock && (targetBlock.type === 'safe_floor' || targetBlock.type === 'safe_wall');
                if (tx >= 0 && tx < this.width && !targetBlock && !(this.player.x === tx && this.player.y === ty) && !isSafeZoneBlock) {
                    enemy.x = tx;
                    enemy.y = ty;
                }
            }
            continue;
        }

        if (Math.abs(enemy.x - this.player.x) + Math.abs(enemy.y - this.player.y) === 1) {
          let dmg = enemy.damage || 1;
          let isCrit = Math.random() < 0.05;
          if (isCrit) dmg += 1;
          this.takeDamage(dmg, 'enemy', isCrit);
          enemy.prepareToShoot = false;
          break; // Stop moving if attacked
        }

        if (enemy.subType === 'archer') {
          const dx = this.player.x - enemy.x;
          const dy = this.player.y - enemy.y;
          if (dx === 0 || dy === 0) { // orthogonal
            const dist = Math.abs(dx) + Math.abs(dy);
            if (dist > 1 && dist <= 5) {
              let hasWall = false;
              const pDx = Math.sign(dx);
              const pDy = Math.sign(dy);
              for (let d = 1; d < dist; d++) {
                 const blockEnt = this.getEntityAt(enemy.x + pDx * d, enemy.y + pDy * d);
                 if (blockEnt && blockEnt.type === 'wall') {
                     hasWall = true;
                     break;
                 }
              }

              if (!hasWall) {
                  if (!enemy.prepareToShoot) {
                     enemy.prepareToShoot = true;
                     this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: '!', color: '#ff0000' });
                     audio.playArcherCharge();
                     break;
                  } else {
                     enemy.prepareToShoot = false;
                     audio.playArcherFire();
                     for (let d = 1; d < dist; d++) {
                        const pathX = enemy.x + pDx * d;
                        const pathY = enemy.y + pDy * d;
                        this.entities.push({ x: pathX, y: pathY, type: 'particle', char: ['|','-'][Math.abs(pDx)], dx: 0, dy: 0, color: '#00ff41' });

                        const enemyInPath = this.getEntityAt(pathX, pathY);
                        if (enemyInPath && enemyInPath.type === 'enemy') {
                            enemyInPath.hp = (enemyInPath.hp || 1) - 1;
                            this.entities.push({ x: pathX, y: pathY, type: 'floating_text', char: '', text: '-1', color: '#00ff41' });
                            if (enemyInPath.hp <= 0) {
                                audio.playEnemyDeath();
                                this.score += this.getEnemyScore(enemyInPath.subType);
                                const gold = this.getEnemyGold(enemyInPath.subType);
                                this.gold += gold;
                                const entIndex = this.entities.indexOf(enemyInPath);
                                if (entIndex > -1) this.entities.splice(entIndex, 1);
                                this.entities.push({ x: pathX, y: pathY, type: 'corpse', char: '%' });
                                this.entities.push({ x: pathX, y: pathY, type: 'explosion', char: '*' });
                                this.entities.push({ x: pathX, y: pathY, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00' });
                            }
                        }
                     }
                     let dmg = 1;
                     let isCrit = Math.random() < 0.05;
                     if (isCrit) dmg += 1;
                     this.takeDamage(dmg, 'enemy', isCrit);
                     break;
                  }
              }
            }
          }
          enemy.prepareToShoot = false;
        }

        if (enemy.subType === 'archer') {
          if (Math.random() > 0.3) {
             const distX = Math.abs(this.player.x - enemy.x);
             const distY = Math.abs(this.player.y - enemy.y);
             let tx = enemy.x;
             let ty = enemy.y;

             if (distX === 0 || distY === 0) {
                 const totalDist = distX + distY;
                 if (totalDist > 5) {
                     if (distX === 0) ty += Math.sign(this.player.y - enemy.y);
                     else tx += Math.sign(this.player.x - enemy.x);
                 } else if (totalDist === 1) {
                     if (distX === 0) ty -= Math.sign(this.player.y - enemy.y);
                     else tx -= Math.sign(this.player.x - enemy.x);
                 }
             } else {
                 if (distX <= distY) tx += Math.sign(this.player.x - enemy.x);
                 else ty += Math.sign(this.player.y - enemy.y);
             }

             if (tx >= 0 && tx < this.width && !this.getEntityAt(tx, ty) && !(this.player.x === tx && this.player.y === ty)) {
               const tb = this.getEntityAt(tx, ty);
               if (!tb || (tb.type !== 'safe_floor' && tb.type !== 'safe_wall')) {
                 enemy.x = tx;
                 enemy.y = ty;
               }
             }
          }
        } else if (enemy.subType === 'brute') {
          const dx = this.player.x - enemy.x;
          const dy = this.player.y - enemy.y;
          if (dx === 0 || dy === 0) { // Aligned
            if (!enemy.prepareToShoot) {
                enemy.prepareToShoot = true;
                this.entities.push({ x: enemy.x, y: enemy.y, type: 'floating_text', char: '', text: '>>>', color: '#ff0000' });
            } else {
                enemy.prepareToShoot = false;
                const pDx = Math.sign(dx);
                const pDy = Math.sign(dy);

                let hitPlayer = false;
                let currentX = enemy.x;
                let currentY = enemy.y;

                while (true) {
                    currentX += pDx;
                    currentY += pDy;

                    if (currentX === this.player.x && currentY === this.player.y) {
                        hitPlayer = true;
                        break;
                    }

                    const blockEnt = this.getEntityAt(currentX, currentY);
                    if (blockEnt) {
                        if (blockEnt.type === 'wall' || blockEnt.type === 'boulder' || blockEnt.type === 'chest') {
                            const entIndex = this.entities.indexOf(blockEnt);
                            if (entIndex > -1) this.entities.splice(entIndex, 1);
                            this.entities.push({ x: currentX, y: currentY, type: 'particle', char: '#', dx: Math.random() - 0.5, dy: Math.random() - 0.5, color: '#888' });
                            audio.playPickaxeBreak();
                        } else if (blockEnt.type === 'enemy') {
                            blockEnt.hp = (blockEnt.hp || 1) - 1;
                            this.entities.push({ x: currentX, y: currentY, type: 'floating_text', char: '', text: '-1', color: '#ff3333', spawnTime: performance.now() });
                            if (blockEnt.hp <= 0) {
                                audio.playEnemyDeath();
                                this.score += this.getEnemyScore(blockEnt.subType);
                                const gold = this.getEnemyGold(blockEnt.subType);
                                this.gold += gold;
                                const entIndex = this.entities.indexOf(blockEnt);
                                if (entIndex > -1) this.entities.splice(entIndex, 1);
                                this.entities.push({ x: currentX, y: currentY, type: 'corpse', char: '%' });
                                this.entities.push({ x: currentX, y: currentY, type: 'explosion', char: '*', spawnTime: performance.now() });
                                this.entities.push({ x: currentX, y: currentY, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
                            } else {
                                currentX -= pDx;
                                currentY -= pDy;
                                break;
                            }
                        } else if (blockEnt.type === 'safe_wall' || blockEnt.type === 'safe_floor') {
                            currentX -= pDx;
                            currentY -= pDy;
                            break;
                        }
                    }

                    if (currentX < 0 || currentX >= this.width) {
                        currentX -= pDx;
                        break;
                    }
                }

                if (hitPlayer) {
                    enemy.x = currentX - pDx;
                    enemy.y = currentY - pDy;

                    let dmg = 1;
                    const knockX = this.player.x + pDx;
                    const knockY = this.player.y + pDy;
                    let wallSlam = false;

                    if (knockX < 0 || knockX >= this.width) {
                        wallSlam = true;
                    } else {
                        const knockEnt = this.getEntityAt(knockX, knockY);
                        if (knockEnt && (knockEnt.type === 'wall' || knockEnt.type === 'boulder' || knockEnt.type === 'enemy' || knockEnt.type === 'chest' || knockEnt.type === 'safe_wall')) {
                            wallSlam = true;
                        } else {
                            this.player.x = knockX;
                            this.player.y = knockY;
                        }
                    }

                    if (wallSlam) {
                        dmg += 1;
                        this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: 'SLAM!', color: '#ffaa00' });
                    }

                    let isCrit = Math.random() < 0.05;
                    if (isCrit) dmg += 1;
                    this.takeDamage(dmg, 'enemy', isCrit);
                } else {
                    enemy.x = currentX;
                    enemy.y = currentY;
                }
            }
          } else {
            enemy.prepareToShoot = false;
            if (Math.random() > 0.3) {
              const dxMove = Math.sign(this.player.x - enemy.x);
              const dyMove = Math.sign(this.player.y - enemy.y);
              let tx = enemy.x;
              let ty = enemy.y;
              if (Math.abs(this.player.x - enemy.x) > Math.abs(this.player.y - enemy.y)) tx += dxMove; else ty += dyMove;

              if (tx >= 0 && tx < this.width && !this.getEntityAt(tx, ty) && !(this.player.x === tx && this.player.y === ty)) {
                const targetBlock = this.getEntityAt(tx, ty);
                if (!targetBlock || (targetBlock.type !== 'safe_floor' && targetBlock.type !== 'safe_wall')) {
                  enemy.x = tx;
                  enemy.y = ty;
                }
              }
            }
          }
        } else if (enemy.subType === 'shaman') {
            const dist = Math.max(Math.abs(this.player.x - enemy.x), Math.abs(this.player.y - enemy.y));
            if (enemy.prepareToShoot || (dist <= 7 && (!enemy.cooldown || enemy.cooldown === 0))) {
                if (!enemy.prepareToShoot) {
                    enemy.prepareToShoot = true;
                    enemy.lightningTarget = { x: this.player.x, y: this.player.y };
                    this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'warning', char: 'X', color: '#ffff00' });
                    audio.playShamanWarn();
                } else {
                    enemy.prepareToShoot = false;
                    enemy.cooldown = 1;
                    if (enemy.lightningTarget) {
                        audio.playShamanStrike();
                        for (let dy = 0; dy <= 2; dy++) {
                            this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y + dy, type: 'particle', char: '|', dx: 0, dy: 0, color: '#00ffff' });
                        }
                        this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'explosion', char: '*' });

                        if (this.player.x === enemy.lightningTarget.x && this.player.y === enemy.lightningTarget.y) {
                            let dmg = 1;
                            let isCrit = Math.random() < 0.05;
                            if (isCrit) dmg += 1;
                            this.takeDamage(dmg, 'enemy', isCrit);
                        }
                        const enemyOnTile = this.getEntityAt(enemy.lightningTarget.x, enemy.lightningTarget.y);
                        if (enemyOnTile && enemyOnTile.type === 'enemy') {
                            enemyOnTile.hp = (enemyOnTile.hp || 1) - 1;
                            this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'floating_text', char: '', text: '-1', color: '#00ffff' });
                            if (enemyOnTile.hp <= 0) {
                                audio.playEnemyDeath();
                                this.score += this.getEnemyScore(enemyOnTile.subType);
                                const gold = this.getEnemyGold(enemyOnTile.subType);
                                this.gold += gold;
                                const entIndex = this.entities.indexOf(enemyOnTile);
                                if (entIndex > -1) this.entities.splice(entIndex, 1);
                                this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'corpse', char: '%' });
                                this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'explosion', char: '*' });
                                this.entities.push({ x: enemy.lightningTarget.x, y: enemy.lightningTarget.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00' });
                            }
                        }
                        enemy.lightningTarget = undefined;
                    }
                }
            } else {
                if (enemy.cooldown && enemy.cooldown > 0) {
                    enemy.cooldown--;
                }
                enemy.prepareToShoot = false;
                if (Math.random() > 0.3) {
                    const dxMove = Math.sign(this.player.x - enemy.x);
                    const dyMove = Math.sign(this.player.y - enemy.y);
                    let tx = enemy.x;
                    let ty = enemy.y;
                    if (Math.abs(this.player.x - enemy.x) > Math.abs(this.player.y - enemy.y)) tx += dxMove; else ty += dyMove;

                    if (tx >= 0 && tx < this.width && !this.getEntityAt(tx, ty) && !(this.player.x === tx && this.player.y === ty)) {
                      enemy.x = tx;
                      enemy.y = ty;
                    }
                }
            }
        } else {
          if (Math.random() > 0.3) {
            const dx = Math.sign(this.player.x - enemy.x);
            const dy = Math.sign(this.player.y - enemy.y);
            const tx = enemy.x + dx;
            const ty = enemy.y + dy;
            const targetBlock = this.getEntityAt(tx, ty);
            const isSafeZoneBlock = targetBlock && (targetBlock.type === 'safe_floor' || targetBlock.type === 'safe_wall');

            if (tx >= 0 && tx < this.width && !targetBlock && !(this.player.x === tx && this.player.y === ty) && !isSafeZoneBlock) {
              enemy.x = tx;
              enemy.y = ty;
            }
          }
        }
      }
    });
  };

  private takeDamage(amount: number, cause: 'enemy' | 'fire', isCrit = false) {
    let finalAmount = amount + Math.floor(Math.max(0, this.player.y - 200) / 100);
    this.hp -= finalAmount;
    this.lastDamageTime = performance.now();
    const dmgText = isCrit ? `-${finalAmount} CRIT!` : `-${finalAmount}`;
    this.entities.push({ x: this.player.x, y: this.player.y, type: 'floating_text', char: '', text: dmgText, color: isCrit ? '#ffaa00' : '#ff3333', spawnTime: performance.now() });
    if (this.hp > 0) audio.playPlayerHurt(isCrit);

    if (this.hp <= 0 && this.gameState !== 'dead' && this.gameState !== 'dying') {
      this.gameState = 'dying';
      this.deathCause = cause;
      this.syncMusic();
      if (cause === 'fire') audio.playPlayerDeathFire();
      else audio.playPlayerDeathMauled();

      if (this.score > this.highScore) {
        this.highScore = this.score;
        this.isNewRecord = true;
        localStorage.setItem('ascent_highscore', this.highScore.toString());
      }

      localStorage.setItem('ascent_emeralds', this.emeralds.toString());

      if (cause === 'fire') {
        this.entities.push({ x: this.player.x, y: this.player.y, type: 'corpse', char: '%' });
      } else {
        this.entities.push({ x: this.player.x, y: this.player.y, type: 'corpse', char: '%' });
      }
      this.entities.push({ x: this.player.x, y: this.player.y, type: 'explosion', char: '*', spawnTime: performance.now() });
      if (cause === 'enemy') {
        const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [-1, 1], [1, -1]];
        for (const [dx, dy] of dirs) {
           if (Math.random() < 0.7) {
              this.entities.push({
                x: this.player.x + dx, y: this.player.y + dy,
                type: 'particle', char: ['/','\\','-','|','`',',','\''][Math.floor(Math.random()*7)],
                spawnTime: performance.now(), dx, dy
              });
           }
        }
      }
      this.render();
    }
  }




  private updateLoop = () => {
    this.rafId = requestAnimationFrame(this.updateLoop);
    if (this.gameState !== 'playing' && this.gameState !== 'dying') return;

    const now = performance.now();
    let shouldRender = false;

    if (this.gameState === 'dying') {
       if (now - this.lastDamageTime > 2400) {
          this.gameState = 'dead';
          this.render();
          return;
       }
       shouldRender = true;
    }

    let hasActiveAnimations = false;
    const oldLength = this.entities.length;
    this.entities = this.entities.filter(e => {
       if (e.type === 'floating_text' && e.spawnTime && now - e.spawnTime > 1000) return false;
       if (e.type === 'particle' && e.spawnTime && now - e.spawnTime > 300) return false;
       if (e.type === 'explosion' && e.spawnTime && now - e.spawnTime > 400) return false;
       if (e.type === 'floating_text' || e.type === 'particle' || e.type === 'explosion') hasActiveAnimations = true;
       return true;
    });

    if (hasActiveAnimations || this.entities.length !== oldLength) {
       shouldRender = true;
    }

    // Fire catchup in safe zone
    if (this.gameState === 'playing') {
      const safeZoneStart = this.player.y - (this.player.y % 100);
      const inSafeZone = this.entities.some(e => e.x === this.player.x && e.y === this.player.y && e.type === 'safe_floor');

      if (inSafeZone && this.player.y > safeZoneStart) {
         // Lock the entrance
         const entranceFloors = this.entities.filter(e => e.y === safeZoneStart && e.type === 'safe_floor');
         entranceFloors.forEach(f => {
            f.type = 'safe_wall';
            f.char = '%';
         });

         if (this.fireY < safeZoneStart - 1) {
             if (now - this.lastFireCatchupTime > 100) {
                 this.fireY++;
                 this.lastFireCatchupTime = now;
                 audio.playFireTick(this.getFireProximity() * 0.5);
                 shouldRender = true;
             }
         }
      }
    }

    if (this.gameState === 'playing') {
      if (this.gameMode === 'timer') {
        const safeZoneStart = this.player.y - (this.player.y % 100);
        const inSafeZone = this.entities.some(e => e.x === this.player.x && e.y === this.player.y && e.type === 'safe_floor');
        const isFullyInsideSafeZone = inSafeZone && this.player.y > safeZoneStart;

        if (isFullyInsideSafeZone) {
            this.lastTurnTime = now;
        }

        const elapsed = Math.max(0, now - this.lastTurnTime);
        if (elapsed > this.turnTimer) {
          this.lastTurnTime = now;
          this.advanceEnemies();
          this.fireY++;
          if (inSafeZone && this.fireY > safeZoneStart - 1) {
              this.fireY = safeZoneStart - 1;
          }
          audio.playFireTick(this.getFireProximity());

          const engulfed = this.entities.filter(e => e.type === 'enemy' && e.y <= this.fireY);
          if (engulfed.length > 0) audio.playEnemyDeath();
          engulfed.forEach(e => {
             this.score += this.getEnemyScore(e.subType);
             const gold = this.getEnemyGold(e.subType);
             this.gold += gold;
             this.entities.push({ x: e.x, y: e.y, type: 'explosion', char: '*', spawnTime: performance.now() });
             this.entities.push({ x: e.x, y: e.y, type: 'floating_text', char: '', text: `+●${gold}`, color: '#ffff00', spawnTime: performance.now() });
          });

          this.entities = this.entities.filter(e => {
             if (e === this.player || e.type === 'explosion' || e.type === 'floating_text') return true;
             if (e.type === 'enemy' && e.y <= this.fireY) return false;
             return e.y >= this.fireY;
          });

          if (this.player.y <= this.fireY) this.takeDamage(2, 'fire');
          this.syncMusic();
        }
        shouldRender = true; // render timer bar at 60fps
      } else {
        shouldRender = true;
      }
    }

    if (shouldRender) {
      this.render();
    }
  }

  public render() {
    this.updateVisibleRows();
    this.generateWorldTo(this.cameraY + this.visibleRows + 5);
    const terminal = document.getElementById('terminal');
    if (!terminal) return;

    const getMenuHtml = (idx: number, text: string) => {
      const isSel = this.menuSelection === idx;
      const content = isSel ? `<span class="player">&gt; ${text} &lt;</span>` : `  ${text}  `;
      return `<div class="menu-item" style="cursor: pointer; display: inline-block; width: 100%; padding: 0.2ch 0;" onmouseenter="window.dispatchEvent(new CustomEvent('menu_hover', {detail: ${idx}}))" onclick="window.dispatchEvent(new CustomEvent('menu_click', {detail: ${idx}}))">${content}</div>\n`;
    };

    if (this.gameState === 'main_menu') {
      let output = '<div style="text-align: center;">\n';
      output += '<span id="ascent-title" style="color: #ff3333; font-weight: bold; font-size: 1.5em; text-shadow: 0 0 10px #ff3333; cursor: pointer;" onclick="window.dispatchEvent(new CustomEvent(\'dev_menu\'))">ASCENT</span>\n\n\n';

      output += `<span class="gold" style="font-size: 0.8em;">Best: ${this.highScore}</span>\n`;
      output += `<span class="emerald" style="font-size: 0.8em;">♦ ${this.emeralds}</span>\n\n`;

      output += getMenuHtml(0, 'Start Run');
      output += getMenuHtml(1, 'Bestiary');
      output += getMenuHtml(2, 'Options');
      output += getMenuHtml(3, 'Quit Game');

      output += '\n\n<span style="font-size: 0.6em; color: #555;">(Use arrow keys to navigate, space/enter to select)</span>';
      output += '</div>';
      terminal.innerHTML = output;
      return;
    }

    if (this.gameState === 'dev_menu') {
      let output = '<div style="text-align: center;">\n\n\n=== DEV MENU ===\n\n';
      output += getMenuHtml(0, 'Skip to Next Safe Zone');
      output += getMenuHtml(1, 'Give 1000 Emeralds');
      output += getMenuHtml(2, 'Reset Emeralds & Score');
      output += getMenuHtml(3, 'Back to Main Menu');
      output += '</div>';
      terminal.innerHTML = output;
      return;
    }    if (this.gameState === 'shop_menu') {
      let output = '<div style="text-align: center; padding: 2ch;">\n';

      if (!this.shopCategory) {
        output += '<span class="gold">=== MERCHANT SHOP ===</span>\n\n';
        output += '<div style="display: inline-flex; flex-direction: column; text-align: left; gap: 0; margin-bottom: 1em;">\n';
        output += `  <div class="gold" style="font-size: 0.8em; line-height: 1.2;">● ${this.gold}</div>\n`;
        output += `  <div class="emerald" style="font-size: 0.8em; line-height: 1.2;">♦ ${this.emeralds}</div>\n`;
        output += '</div>\n';
        output += getMenuHtml(0, 'Items');
        output += getMenuHtml(1, 'Equipment');
        output += getMenuHtml(2, 'Training');
        output += getMenuHtml(3, 'Upgrades');
        output += '\n' + getMenuHtml(4, 'Exit Shop');
        output += '\n<span style="font-size:0.5em">Tap to open category</span>\n';
      } else {
        const isMeta = this.shopCategory === 'Upgrades';
        const currencySym = isMeta ? '<span class="emerald">♦</span>' : '<span class="gold">●</span>';
        const currencyVal = isMeta ? this.emeralds : this.gold;
        output += `<span class="gold">=== ${this.shopCategory.toUpperCase()} ===</span>\n\n`;
        output += `${currencySym} ${currencyVal}\n\n`;

        if (this.shopCategory === 'Upgrades') {
           output += getMenuHtml(0, `Max HP +5 (${currencySym} 50)`);
           output += getMenuHtml(1, `Base DMG +1 (${currencySym} 100)`);
        } else if (this.shopCategory === 'Training') {
           output += getMenuHtml(0, `Damage +1 (${currencySym} 50)`);
           output += getMenuHtml(1, `Speed Up (${currencySym} 100)`);
        } else if (this.shopCategory === 'Items') {
           output += getMenuHtml(0, `Health Potion (${currencySym} 25)`);
           output += getMenuHtml(1, `Bomb (${currencySym} 50)`);
        } else if (this.shopCategory === 'Equipment') {
           output += getMenuHtml(0, `Iron Sword (${currencySym} 150)`);
           output += getMenuHtml(1, `Steel Shield (${currencySym} 200)`);
        }
        output += '\n' + getMenuHtml(2, 'Back to Categories');
      }

      output += '</div>';
      terminal.innerHTML = output;
      return;
    }

    if (this.gameState === 'bestiary') {
      let output = '<div style="text-align: left; padding-left: 2ch; padding-right: 2ch; font-size: 0.9em;">\n';
      output += '<div style="text-align: center; color: #d4af37; margin-bottom: 1ch;">=== BESTIARY ===</div>\n';

      output += '<div style="margin-bottom: 0.8em;">';
      output += '<span class="enemy">g</span> <span style="color:#aaa; font-weight:bold;">Goblin</span> <span style="color:#888;">[HP:1 DMG:1]</span>\n';
      output += '<span style="color:#ccc; font-size: 0.85em;">Basic melee grunt.</span></div>';

      output += '<div style="margin-bottom: 0.8em;">';
      output += '<span class="enemy">r</span> <span style="color:#aaa; font-weight:bold;">Runner</span> <span style="color:#888;">[HP:1 DMG:1]</span>\n';
      output += '<span style="color:#ccc; font-size: 0.85em;">Moves 2 tiles per turn.</span></div>';

      output += '<div style="margin-bottom: 0.8em;">';
      output += '<span class="enemy">a</span> <span style="color:#aaa; font-weight:bold;">Archer</span> <span style="color:#888;">[HP:1 DMG:1]</span>\n';
      output += '<span style="color:#ccc; font-size: 0.85em;">Shoots lasers from afar.</span></div>';

      output += '<div style="margin-bottom: 0.8em;">';
      output += '<span class="enemy">B</span> <span style="color:#aaa; font-weight:bold;">Brute </span> <span style="color:#888;">[HP:3 DMG:2]</span>\n';
      output += '<span style="color:#ccc; font-size: 0.85em;">Bullcharges & knocks back.</span></div>';

      output += '<div style="margin-bottom: 0.8em;">';
      output += '<span class="enemy">S</span> <span style="color:#aaa; font-weight:bold;">Shaman</span> <span style="color:#888;">[HP:1 DMG:1]</span>\n';
      output += '<span style="color:#ccc; font-size: 0.85em;">Lightning strikes your tile.</span></div>';

      output += '<div class="menu-item" style="text-align: center; margin-top: 1ch; cursor: pointer;" onmouseenter="window.dispatchEvent(new CustomEvent(\'menu_hover\', {detail: 0}))" onclick="window.dispatchEvent(new CustomEvent(\'menu_click\', {detail: 0}))">\n<span class="player">&gt; Back &lt;</span>\n</div>';
      output += '</div>';
      terminal.innerHTML = output;
      return;
    }

    if (this.gameState === 'options_menu') {
      let output = '<div style="text-align: center;">\n\n\n<span class="gold">=== OPTIONS ===</span>\n\n\n';

      const modeStr = this.gameMode === 'timer' ? '[ Classic ]' : '[ Casual ]';
      output += getMenuHtml(0, `Mode: ${modeStr}`);
      const skinStr = !hasTiles() ? '[ ASCII ]' : getSkin() === 'pixel' ? '[ Pixel ]' : '[ ASCII ]';
      output += getMenuHtml(1, `Tiles: ${skinStr}`);
      const musicStr = audio.isMusicEnabled() ? '[ On ]' : '[ Off ]';
      output += getMenuHtml(2, `Music: ${musicStr}`);
      const sfxStr = audio.isSfxEnabled() ? '[ On ]' : '[ Off ]';
      output += getMenuHtml(3, `SFX: ${sfxStr}`);
      output += getMenuHtml(4, 'Back');

      output += '\n<span style="font-size:0.5em">Swipe L/R to change setting</span>\n';
      output += '<span style="font-size:0.5em">Tap to select</span>\n';
      output += '</div>';
      terminal.innerHTML = output;
      return;
    }

    if (this.gameState === 'exit') {
      terminal.innerHTML = '<div style="text-align: center;">\n\n\n<span class="gold">=== GOODBYE ===</span>\n\n\n<span style="font-size:0.5em">You may close this tab.</span></div>';
      return;
    }

    if (this.gameState === 'dead') {
      let output = '<div style="text-align: center;">\n\n\n';
      if (this.deathCause === 'fire') {
        output += '<span class="fire">=== YOU BURNED ===</span>\n\n';
      } else {
        output += '<span class="mauled">=== YOU WERE MAULED ===</span>\n\n';
      }
      output += `<div style="display: flex; flex-direction: column; align-items: center; gap: 1ch;">`;

      output += `<div>`;
      if (this.isNewRecord) {
        output += `<div class="gold-glow" style="font-weight: bold;">NEW HIGH SCORE</div>`;
      } else {
        output += `<div style="color: #888;">High Score</div>`;
      }
      output += `<div><span class="chest">▣</span> ${this.highScore}</div>`;
      output += `</div>`;

      output += `<div>`;
      output += `<div style="color: #888;">Score</div>`;
      output += `<div><span class="chest">▣</span> ${this.score}</div>`;
      output += `</div>`;

      output += `<div>`;
      output += `<div style="color: #888;">Steps</div>`;
      output += `<div><span class="steps-icon">▪▪</span> ${this.highestY}</div>`;
      output += `</div>`;

      output += `<div>`;
      output += `<div style="color: #888;">Emerald</div>`;
      output += `<div><span class="emerald">+♦ ${this.runEmeralds}</span></div>`;
      output += `</div>`;

      output += `</div>\n\n`;
      output += 'Swipe or Press Key\nto return to Menu\n</div>';
      terminal.innerHTML = output;
      return;
    }

    let uiOutput = '\n';

    const gridWidth = this.width * 2 - 1; // 21
    const barInnerLength = gridWidth - 2; // 19
    let timerStr = '';

    if (this.gameMode === 'timer') {
      const now = performance.now();
      const elapsed = Math.max(0, now - this.lastTurnTime);
      const remainingRatio = Math.max(0, 1 - (elapsed / this.turnTimer));
      const filledChars = Math.ceil(remainingRatio * barInnerLength);
      timerStr = '='.repeat(filledChars) + ' '.repeat(barInnerLength - filledChars);
    } else {
      const turnsLeft = this.maxTurnsForFire - (this.turnsTaken % this.maxTurnsForFire);
      const ratio = turnsLeft / this.maxTurnsForFire;
      const filledChars = Math.ceil(ratio * barInnerLength);
      timerStr = '#'.repeat(filledChars) + ' '.repeat(barInnerLength - filledChars);
    }



    // HOTBAR (replacing the top gap)
    uiOutput += '<div style="width: 100%; text-align: center; display: flex; justify-content: center; gap: 2ch; margin-bottom: 0.5ch;">';
    const hotbarItems = ['Pickaxe', 'HP Potion', 'Dash', 'Kick'];
    for (let i = 0; i < 4; i++) {
        let itemChar = ' ';
        let itemCount = '';
        let isSkill = false;
        let isActive = false;
        let isOnCooldown = false;

        if (hotbarItems[i] === 'Dash') {
            itemChar = icon('ui.dash', '»');
            isSkill = true;
            if (this.activeSkill === 'dash') isActive = true;
            if (this.dashCooldown > 0) { isOnCooldown = true; itemCount = this.dashCooldown.toString(); }
        } else if (hotbarItems[i] === 'Kick') {
            itemChar = icon('ui.kick', '⇲');
            isSkill = true;
            if (this.activeSkill === 'kick') isActive = true;
            if (this.kickCooldown > 0) { isOnCooldown = true; itemCount = this.kickCooldown.toString(); }
        } else {
            const entry = this.inventory.find(inv => inv.item === hotbarItems[i]);
            if (entry && entry.count > 0) {
               itemChar = hotbarItems[i] === 'Pickaxe' ? icon('ui.pickaxe', '⛏') : icon('ui.potion', '♥');
               itemCount = entry.count.toString();
            }
        }

        const bgColor = isActive ? '#004400' : (isOnCooldown ? '#330000' : 'transparent');
        const color = isActive ? '#00ff00' : (isOnCooldown ? '#ff3333' : '#ffffff');
        const clickEvent = isSkill ? `onmousedown="window.toggleSkill('${hotbarItems[i].toLowerCase()}')" ontouchstart="window.toggleSkill('${hotbarItems[i].toLowerCase()}')"` : '';

        uiOutput += `<span class="interactive player" style="background-color: ${bgColor}; color: ${color}; cursor: pointer; padding: 0 0.5ch;" ${clickEvent}>[${itemChar}${itemCount ? ' '+itemCount : ''}]</span>`;
    }
    uiOutput += '</div>';

    uiOutput += '<div style="display: flex; justify-content: space-between; text-align: left; width: 100%;">';
    uiOutput += '<div>';
    uiOutput += `${icon('ui.heart', '<span class="heart">♥</span>')}  ${this.hp}/${this.maxHp}<br>`;
    uiOutput += `${icon('ui.gold', '<span class="gold">●</span>')}  ${this.gold}<br>`;
    uiOutput += `${icon('ui.emerald', '<span class="emerald">♦</span>')}  ${this.emeralds}<br>`;
    uiOutput += `${icon('ui.score', '<span class="chest">▣</span>')}  ${this.score}`;
    uiOutput += '</div>';

    uiOutput += '<div style="display: flex; flex-direction: column; justify-content: flex-end; text-align: right;">';
    uiOutput += `<div class="interactive player" style="cursor: pointer; padding: 0.5ch 1ch;" onmousedown="window.openInv()" ontouchstart="window.openInv()">[ INV ]</div>`;
    uiOutput += `<div class="interactive player" style="cursor: pointer; padding: 0.5ch 1ch;" onmousedown="window.openStats()" ontouchstart="window.openStats()">[ STATS ]</div>`;
    uiOutput += '</div>';
    uiOutput += '</div>';

    let output = `<div style="width: 100%; text-align: center; pointer-events: none; color: #888;">[<span style="color: #fff;">${timerStr}</span>]<br>${icon('ui.steps', '<span class="steps-icon">▪▪</span>')}  ${this.highestY}</div>`;

    // Render game board from top to bottom
    const pixel = pixelOn();
    for (let r = this.visibleRows - 1; r >= 0; r--) {
      const worldY = this.cameraY + r;
      let rowStr = '';
      for (let c = 0; c < this.width; c++) {
        let char = '<span style="color: #333">.</span>';
        let cls = '';
        let style = '';
        let layers: string[] = ['floor']; // pixel skin: sprite layers, top first
        let overlayHtml = '';

        const isFire = worldY <= this.fireY;

        let baseEntity = null;
        const ents = this.entities.filter(e => e.x === c && e.y === worldY);

        const isPlayerTile = this.player.x === c && this.player.y === worldY;
        const shouldDrawPlayer = isPlayerTile && (this.gameState === 'playing' || (this.gameState === 'dying' && this.deathCause === 'enemy'));

        if (shouldDrawPlayer) {
          baseEntity = this.player;
        } else {
          const baseEnts = ents.filter(e => e.type !== 'particle' && e.type !== 'explosion' && e.type !== 'floating_text');
          if (baseEnts.length > 0) {
             const revBaseEnts = baseEnts.slice().reverse();
             baseEntity = revBaseEnts.find(e => e.type === 'enemy') ||
                          revBaseEnts.find(e => e.type !== 'corpse' && e.type !== 'footprint') ||
                          revBaseEnts.find(e => e.type === 'footprint') ||
                          revBaseEnts.find(e => e.type === 'corpse') ||
                          revBaseEnts[0];
          }
        }

        const overlays = ents.filter(e => e.type === 'particle' || e.type === 'explosion' || e.type === 'floating_text' || e.type === 'warning');
        for (const overlay of overlays) {
           let oChar = overlay.char;
           let oStyle = 'position: absolute; pointer-events: none; z-index: 5; ';
           const now = performance.now();
           const st = overlay.spawnTime || now;
            if (overlay.type === 'floating_text') {
                oChar = overlay.text || '';
                const floatUp = Math.min(1, (now - st) / 1000);
                oStyle += `color: ${overlay.color || '#ff3333'}; font-weight: bold; white-space: nowrap; transform: translate(-50%, -${floatUp * 2}ch); opacity: ${1 - floatUp}; `;
           } else if (overlay.type === 'warning') {
               oStyle += `color: ${overlay.color || '#ffff00'}; font-weight: bold; `;
           } else if (overlay.type === 'particle') {
               const progress = Math.min(1, (now - st) / 300);
               const px = (overlay.dx || 0) * progress * 20;
               const py = -(overlay.dy || 0) * progress * 20;
               oStyle += `display: inline-block; transform: translate(${px}px, ${py}px); opacity: ${1 - progress}; `;
               if (overlay.color) oStyle += `color: ${overlay.color}; `;
           } else if (overlay.type === 'explosion') {
               const progress = Math.min(1, (now - st) / 400);
               oChar = '*';
               oStyle += `display: inline-block; transform: scale(${1 + progress}); color: #ff3300; opacity: ${1 - progress}; `;
           }
           const oTile = pixel ? overlayTile(overlay) : null;
           if (oTile) overlayHtml += tileOverlay(oTile, oStyle);
           else if (pixel) overlayHtml += `<span style="${oStyle} left: 50%; top: 0;"><span class="${overlay.type}">${oChar}</span></span>`;
           else overlayHtml += `<span style="${oStyle}"><span class="${overlay.type}">${oChar}</span></span>`;
        }

        const fireTile = `fire.${Math.abs(worldY * 13 + c * 7 + Math.floor(performance.now() / 150)) % 6}`;
        const under = isFire ? fireTile : 'floor';
        if (baseEntity && baseEntity.type === 'player') {
           char = baseEntity.char;
           cls = 'player';
           layers = ['player', under];

           if (this.gameState === 'dying') {
             style += 'color: #ff0000; ';
           } else {
             const now = performance.now();
             const timeSinceDamage = now - this.lastDamageTime;
             if (timeSinceDamage < 300) {
               const shakeAmt = Math.sin(now / 15) * 4;
               style += `display: inline-block; transform: translateX(${shakeAmt}px); color: #ff0000; `;
             }
           }

           if (isFire) {
             style += 'background-color: #aa0000; color: #ffffff; ';
           }
        } else if (baseEntity && baseEntity.type === 'corpse') {
            char = `<span style="position: absolute; color: #aa0000; z-index: 0; left: 0;">%</span><span style="position: relative; z-index: 1;">&</span>`;
            cls = 'corpse';
            layers = ['corpse', under];
            if (isFire) {
              style += 'background-color: #aa0000; ';
            }
        } else if (isFire) {
           const fireChars = ['≈', '~', '*', '%', '&', '^'];
           const now = performance.now();
           const phase = ((now % 600) / 600) * Math.PI * 2;
           const offset = (worldY * 3 + c * 2) * 0.5; // lower offset multiplier for clustered fire
           const intensity = (Math.sin(phase + offset) + 1) / 2; // 0 to 1
           const colors = ['#ff0000', '#ff3300', '#ff6600', '#ff9900', '#ffbb00', '#ffdd00'];
           const cIdx = Math.min(colors.length - 1, Math.floor(intensity * colors.length));
           const color = colors[cIdx];
           const shadow = Math.floor(5 + intensity * 5);
           style += `color: ${color}; text-shadow: 0 0 ${shadow}px ${color}; `;
           const timeFrame = Math.floor(performance.now() / 150);
           const noise = Math.abs(worldY * 13 + c * 7 + timeFrame) % fireChars.length;
           char = fireChars[noise];
           cls = 'sea-fire';
           layers = [fireTile];
        } else {
          if (baseEntity && baseEntity.type !== 'explosion' && baseEntity.type !== 'particle') {
            char = baseEntity.char;
            cls = baseEntity.type;
            const t = entityTile(baseEntity);
            layers = baseEntity.type === 'safe_floor' || baseEntity.type === 'wall' || baseEntity.type === 'safe_wall' ? [t]
              : [t, baseEntity.type === 'merchant' ? 'safe_floor' : 'floor'];

            if (baseEntity.type === 'footprint') {
               style += 'color: #880000; '; // Dried blood
            } else if (baseEntity.type === 'chest' && baseEntity.subType === 'purple') {
               if (baseEntity.looted) {
                  cls = 'chest-looted';
               } else {
                  style += 'color: #aa00ff; text-shadow: 0 0 8px #aa00ff; ';
               }
            } else if (baseEntity.type === 'chest' && baseEntity.looted) {
               cls = 'chest-looted';
            } else if (baseEntity.type === 'enemy' && baseEntity.lastDamageTime) {
               const now = performance.now();
               const timeSinceDamage = now - baseEntity.lastDamageTime;
               if (timeSinceDamage < 300) {
                 const shakeAmt = Math.sin(now / 15) * 4;
                 style += `display: inline-block; transform: translateX(${shakeAmt}px); color: #ffffff; `;
               }
            }
          }
        }


        if (pixel) {
          rowStr += tileCell(layers, overlayHtml, style.replace(/(^|; )(color|text-shadow|background-color):[^;]*;/g, '$1'));
          continue;
        }
        rowStr += overlayHtml;
        if (cls) {
          if (style) {
            rowStr += `<span class="${cls}" style="${style}">${char}</span>`;
          } else {
            rowStr += `<span class="${cls}">${char}</span>`;
          }
        } else {
          rowStr += char;
        }

        if (c < this.width - 1) {
          rowStr += ' '; // Add space to make tiles square
        }
      }
      output += pixel ? `<div class="tile-row">${rowStr}</div>` : rowStr + '\n';
    }

    output += uiOutput;

    if (this.gameState === 'stats_menu') {
      output += `<div style="position: absolute; top: 10%; bottom: 10%; left: 1ch; right: 1ch; background: rgba(0,0,0,0.95); border: 2px solid #555; z-index: 10; display: flex; flex-direction: column; justify-content: center; align-items: center; box-shadow: 0 0 20px #000; box-sizing: border-box; padding: 1ch; white-space: normal;">`;
      output += `<span class="gold" style="position: absolute; top: 1ch; white-space: nowrap;">=== STATS ===</span>`;

      output += `<div style="display: flex; gap: 2ch; margin-bottom: 2ch; border-bottom: 1px solid #555; padding-bottom: 1ch;">`;
      output += `<span style="color: ${this.statsTab === 'Stats' ? '#fff' : '#666'};">Stats</span>`;
      output += `<span style="color: ${this.statsTab === 'Upgrades' ? '#fff' : '#666'};">Upgrades</span>`;
      output += `</div>`;

      if (this.statsTab === 'Stats') {
         output += `<div>Max HP: ${this.maxHp}</div>`;
         output += `<div>Damage: 1</div>`;
         output += `<div style="margin-bottom: 2ch;">Movement: 1</div>`;
      } else {
         output += `<div>Max HP: Lv ${this.upgrades.maxHp}</div>`;
         output += `<div style="margin-bottom: 2ch;">Base DMG: Lv ${this.upgrades.baseDmg}</div>`;
      }

      output += getMenuHtml(0, 'Back');
      output += `<div style="font-size: 0.5em; margin-top: 1ch; color: #888;">Swipe L/R to change tabs</div>`;
      output += `</div>`;
    } else if (this.gameState === 'inv_menu') {
      output += `<div style="position: absolute; top: 10%; bottom: 10%; left: 1ch; right: 1ch; background: rgba(0,0,0,0.95); border: 2px solid #555; z-index: 10; display: flex; flex-direction: column; justify-content: center; align-items: center; box-shadow: 0 0 20px #000; box-sizing: border-box; padding: 1ch; white-space: normal;">`;
      output += `<span class="gold" style="position: absolute; top: 1ch; white-space: nowrap;">=== INVENTORY ===</span>`;

      output += `<div style="display: flex; gap: 2ch; margin-bottom: 2ch; border-bottom: 1px solid #555; padding-bottom: 1ch;">`;
      output += `<span style="color: ${this.invTab === 'Items' ? '#fff' : '#666'};">Items</span>`;
      output += `<span style="color: ${this.invTab === 'Equipment' ? '#fff' : '#666'};">Equipment</span>`;
      output += `</div>`;

      const activeList = this.invTab === 'Items' ? this.inventory : this.equipment;

      if (activeList.length === 0) {
         output += `<div style="margin-bottom: 2ch;">${this.invTab} empty.</div>`;
      } else {
         for (let i = 0; i < activeList.length; i++) {
            const invEntry = activeList[i];
            output += getMenuHtml(i, `x${invEntry.count} ${invEntry.item}`);
         }
      }
      output += `<div style="margin-top: 2ch;">`;
      output += getMenuHtml(activeList.length, 'Back');
      output += `</div>`;
      output += `<div style="font-size: 0.5em; margin-top: 1ch; color: #888;">Swipe L/R to change tabs</div>`;
      output += `</div>`;
    }

    terminal.innerHTML = output;
  }
}
