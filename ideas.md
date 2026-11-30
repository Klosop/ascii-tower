# ASCII Game Ideas and Future Features

## Death Animations
1. **The ASCII Shatter (Explosion)**: Turn enemies into a temporary "corpse" entity for 400ms. Over that time, the character rapidly changes from `*` to `+` to `.` while using a CSS transform to visually scale up (`scale(2)`) and fade out (`opacity: 0`). It gives a satisfying "pop" effect.
2. **The Blood Stain (Persistent)**: When the enemy dies, replace it with a dark red `.` or `%` that stays on the floor permanently. You can walk over it freely, leaving a trail of bloodstains behind you detailing exactly where your fights took place.
3. **The Abyss Drop (Gravity)**: The enemy turns gray, shrinks (`scale(0.5)`), and visually falls downward (`translateY(10px)`) over half a second before disappearing, making it look like you knocked them down a chasm.
4. **The Gold Burst**: Instead of a body, enemies instantly burst into 2 or 3 tiny gold sparks (`.`) that quickly fly outward in random directions and then turn into actual collectible `●` gold coins on the floor.

## Gameplay & Progression
1. **A Shop / Meta-progression**: A menu between runs (or an in-game merchant) where you can spend your Gold on permanent upgrades (like max HP, better damage, or longer timers).
2. **More Complex Enemies**: Enemies that shoot projectiles, move two spaces at a time, or take more hits to kill.
3. **Power-ups from Chests**: Have the chests occasionally drop items instead of just healing/gold (like a bomb, a shield, or a screen-clear).

## Stat System
1. **💪 STR (Strength)**: Increases Base Damage.
2. **🗡️ DEX (Dexterity)**: Increases Base Crit Chance (%) and Dodge Chance.
3. **❤️ CON (Constitution)**: Increases Max HP, and potentially offers fire damage resistance.
4. **🍀 LUC (Luck)**: Increases chest gold yields, and gives minor boosts to both Crit and Dodge chances.
5. **💨 AGI (Agility)**: Could grant a "Free Turn" (move twice in a row) or slow down the creeping fire.
6. **🧠 INT (Intelligence)**: Could enable spells/abilities (Push, Fireball) or increase bomb radius.
7. **🩸 VIT (Vitality)**: Could offer passive healing over time or bonus healing when looting a chest.
8. **👁️ PER (Perception)**: Could reveal traps, increase chest spawn rates, or expand vision in dark levels.

## New Enemy Ideas
1. **The Kamikaze / Bomber (`b`)**: Runs toward you, but when exactly 1 tile away, stops and ignites. Detonates next turn in a 3x3 explosion, instantly killing itself and destroying everything around it (walls, boulders, enemies, and heavily damaging you).
2. **The Wraith / Ghost (`W`)**: Ignores physics. Can walk directly through walls, boulders, and chests without destroying them. Forces constant repositioning.
3. **The Necromancer (`N`)**: A cowardly enemy that runs away. Every few turns it targets a corpse (`%`) and resurrects it back into a basic Goblin (`g`).
4. **The Shieldbearer (`D` for Defender)**: Has a massive shield blocking its front. If attacked directly face-to-face, you deal 0 damage. You *must* maneuver around to attack from the side or back, or use an environmental hazard (fire, shaman lightning, brute charge).
5. **The Hook-Thrower (`h`)**: If it has a clear line of sight, throws a chain that yanks you 3 tiles directly toward it. Getting pulled out of cover is terrifying, especially if pulled onto a Shaman's lightning tile or into a Brute's charging path.

## Item & Consumables Ideas
1. **Upgradable Potions**: Potion potency can be upgraded in the shop (e.g., HP Potion heals 10 instead of 5).

## Player Mechanics Ideas
1. **The "Kick" / Push Mechanic (Environmental Combat)**: Ability or item to shove an enemy back 1 tile (into fire, lightning traps, or walls).
2. **Destructible Terrain & Mining**: Pickaxes or bombs to break through boulders or walls to create escape routes.
3. **The "Dash"**: A cooldown or stamina-based move to jump 2 tiles in a single turn.
4. **Ranged Throwables**: Throwing knives, javelins, or spells to attack from afar.
5. **Backstabs / Flanking**: Attacking an enemy from behind guarantees a critical hit.
