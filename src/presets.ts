export interface FactionDemoPreset {
  id: string;
  name: string;
  skirmish: string;
  full: string;
}

export const DEMO_SKIRMISH_PLAYER = `++ Blessed Sisters - Firefight Demo [GFF 300pts] [6 Units] ++

Canoness [1] Q4+ D4+ | 75pts | Hero, Tough(3), Devout, Fast
Energy Sword (A3, AP(1), Rending), Plasma Pistol (12", A1, AP(4))

Warrior Sister [1] Q4+ D4+ | 35pts | Devout
Battle Rifle (24", A2), Strike (A1)

Support Sister [1] Q4+ D4+ | 55pts | Devout, Relentless
Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), Strike (A1)

Sniper Sister [1] Q4+ D4+ | 45pts | Devout, Scout, Stealth
Sniper Rifle (30", A1, AP(1), Reliable), Strike (A1)

Assault Sister [1] Q4+ D4+ | 45pts | Devout, Flying, Fast
Pistol (12", A1), Energy Sword (A2, AP(1), Rending)

Protector Sister [1] Q4+ D3+ | 45pts | Devout, Tough(3)
Energy Halberd (A2, AP(2)), Pistol (12", A1)`;

export const DEMO_SKIRMISH_AI = `++ Orc Marauders - Firefight Demo [GFF 300pts] [6 Units] ++

Orc Boss [1] Q4+ D4+ | 75pts | Hero, Tough(3), Ferocious, Bad Shot
Ultra-Claw (A3, AP(2)), Pistol (12", A1)

Orc Boy [1] Q4+ D5+ | 35pts | Ferocious, Bad Shot
Carbine (18", A2), Hand Weapon (A2)

Orc Loota [1] Q4+ D5+ | 55pts | Ferocious, Bad Shot, Relentless
Rocket Launcher (24", A1, AP(2), Blast(3)), Hand Weapon (A1)

Infiltrator Sniper Orc [1] Q4+ D5+ | 45pts | Ferocious, Scout, Stealth
Scoped Carbine (24", A1, AP(1), Reliable), Hand Weapon (A1)

Jump Pack Orc [1] Q4+ D5+ | 45pts | Ferocious, Flying, Fast
Pistol (12", A1), Choppa (A2, AP(1))

Ultra Veteran Orc [1] Q3+ D2+ | 45pts | Ferocious, Slow, Tough(3)
Twin Carbine (18", A2), Power Claw (A2, AP(2))`;

export const DEMO_FULL_PLAYER = `++ Blessed Sisters - Full Scale Demo [GF 1000pts] [6 Units] ++

Warrior Sisters [5] Q4+ D4+ | 125pts | Devout
4x Battle Rifle (24", A1), Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 5x Strike (A1)

Sister APC [1] Q4+ D2+ | 165pts | Fast, Impact(3), Tough(6), Transport(11)
Twin Heavy Bolter (24", A4, AP(1))

Biker Sisters [3] Q4+ D4+ | 160pts | Devout, Fast, Impact(1), Tough(3)
3x Twin Carbine (18", A2), 3x Chain-Sword (A2, AP(1))

Assault Sisters [5] Q4+ D4+ | 165pts | Devout, Flying, Fast
5x Pistol (12", A1), 5x Energy Sword (A2, AP(1), Rending)

Assault Walker [1] Q4+ D2+ | 190pts | Fear(1), Tough(9), Devout
Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), Twin Heavy Flails (A6, AP(2))

Organ Tank [1] Q4+ D2+ | 195pts | Fast, Impact(6), Tough(9), Devout
Organ Missile Salvo (30", A2, AP(2), Blast(3)), Storm Rifle (24", A3)`;

export const DEMO_FULL_AI = `++ Orc Marauders - Full Scale Demo [GF 1000pts] [6 Units] ++

Orc Berserkers [5] Q4+ D5+ | 125pts | Ferocious, Furious
5x War-Spear (A2, AP(1)), 5x Pistol (12", A1)

Orc Truck [1] Q4+ D2+ | 165pts | Fast, Impact(3), Tough(6), Transport(11), Bad Shot
Heavy Machinegun (30", A3, AP(1))

Orc Bikers [3] Q4+ D4+ | 160pts | Ferocious, Fast, Impact(1), Tough(3), Bad Shot
3x Twin Shoota (18", A4), 3x Axe (A2, AP(1))

Orc Hover Bikers [3] Q4+ D4+ | 165pts | Ferocious, Flying, Fast, Tough(3), Bad Shot
3x Twin Rocket Pod (24", A1, AP(2), Blast(3)), 3x Hand Weapon (A2)

Orc Boss Walker [1] Q4+ D2+ | 190pts | Fear(1), Tough(9), Ferocious, Bad Shot
Plasma Cannon (24", A2, AP(3)), Buzzsaw Claw (A5, AP(3))

Orc Looted Tank [1] Q4+ D2+ | 195pts | Impact(6), Tough(9), Bad Shot
Battle Cannon (30", A2, AP(2), Blast(3)), Big Shoota (24", A3)`;

export const FACTION_DEMO_PRESETS: FactionDemoPreset[] = [
  {
    id: 'blessed_sisters',
    name: 'Blessed Sisters',
    skirmish: DEMO_SKIRMISH_PLAYER,
    full: DEMO_FULL_PLAYER,
  },
  {
    id: 'orc_marauders',
    name: 'Orc Marauders',
    skirmish: DEMO_SKIRMISH_AI,
    full: DEMO_FULL_AI,
  },
  {
    id: 'human_defense_force',
    name: 'Human Defense Force',
    skirmish: `++ Human Defense Force - Firefight Demo [GFF 300pts] [6 Units] ++

Company Leader [1] Q4+ D5+ | 60pts | Hero, Tough(3)
Power Sword (A3, AP(2)), Plasma Pistol (12", A1, AP(4))

Infantry Squad [3] Q5+ D5+ | 50pts
3x Laser Rifle (24", A1), 3x CCW (A1)

Storm Troopers [1] Q4+ D4+ | 45pts | Strider
Hot-Shot Rifle (24", A2, AP(2)), CCW (A1)

Sniper Trooper [1] Q4+ D5+ | 45pts | Scout, Stealth
Sniper Rifle (30", A1, AP(1), Reliable), CCW (A1)

Heavy Weapon Team [1] Q5+ D5+ | 50pts | Tough(3), Relentless
Autocannon (36", A3, AP(2)), CCW (A1)

Ogre Bodyguard [1] Q4+ D3+ | 50pts | Tough(3), Furious
Ripper Gun (12", A3, AP(1)), Slab Shield Bash (A3, AP(1))`,
    full: `++ Human Defense Force - Full Scale Demo [GF 1000pts] [6 Units] ++

Infantry Squad [5] Q5+ D5+ | 100pts
4x Laser Rifle (24", A1), Flamer (12", A1, Blast(3), Reliable), 5x CCW (A1)

Military APC [1] Q4+ D2+ | 155pts | Fast, Impact(3), Tough(6), Transport(11)
Heavy Machinegun (30", A3, AP(1))

Rough Riders [3] Q4+ D4+ | 145pts | Fast, Impact(2), Tough(3)
3x Explosive Lance (A2, AP(2), Blast(3)), 3x Pistol (12", A1)

Light Walker [1] Q4+ D2+ | 150pts | Fast, Strider, Tough(6)
Plasma Cannon (30", A1, AP(4), Blast(3)), Stomp (A2, AP(1))

Attack Flame Tank [1] Q4+ D2+ | 200pts | Fast, Impact(6), Tough(9)
Inferno Flamer (18", A2, AP(1), Blast(3), Reliable), Heavy Machinegun (30", A3, AP(1))

Main Battle Tank [1] Q4+ D2+ | 250pts | Impact(6), Tough(12)
Battle Cannon (36", A2, AP(2), Blast(3)), Lascannon (36", A1, AP(3), Deadly(3))`,
  },
  {
    id: 'dark_brothers',
    name: 'Dark Brothers (Carcharodons)',
    skirmish: `++ Dark Brothers - Firefight Demo [GFF 300pts] [5 Units] ++

Dark Master Brother [1] Q3+ D3+ | 85pts | Hero, Tough(3), Grim
Energy Saw-Claw (A3, AP(2), Rending), Plasma Pistol (12", A1, AP(4))

Dark Battle Brother [1] Q3+ D3+ | 45pts | Grim
Heavy Rifle (24", A2, AP(1)), CCW (A1)

Dark Assault Brother [1] Q3+ D3+ | 55pts | Grim, Flying, Fast
Heavy Pistol (12", A1, AP(1)), Chainsword (A3, AP(1))

Dark Pathfinder [1] Q3+ D4+ | 50pts | Grim, Scout, Stealth
Sniper Rifle (30", A1, AP(1), Reliable), CCW (A1)

Dark Destroyer [1] Q3+ D2+ | 65pts | Grim, Tough(3)
Storm Bolter (24", A2, AP(1)), Thunder Hammer (A2, AP(3))`,
    full: `++ Dark Brothers - Full Scale Demo [GF 1000pts] [5 Units] ++

Dark Battle Brothers [5] Q3+ D3+ | 175pts | Grim
4x Heavy Rifle (24", A1, AP(1)), Plasma Rifle (24", A1, AP(4)), 5x CCW (A1)

Dark APC [1] Q3+ D2+ | 165pts | Fast, Impact(3), Tough(6), Transport(11)
Twin Heavy Bolter (24", A4, AP(1))

Dark Bikers [3] Q3+ D3+ | 195pts | Grim, Fast, Impact(2), Tough(3)
3x Twin Heavy Rifle (24", A2, AP(1)), 3x Chainsword (A2, AP(1))

Dark Attack Walker [1] Q3+ D2+ | 220pts | Fear(1), Tough(9), Grim
Plasma Cannon (30", A1, AP(4), Blast(3)), Dread Power Fist (A4, AP(3))

Dark Battle Tank [1] Q3+ D2+ | 245pts | Impact(6), Tough(12)
Twin Lascannon (36", A2, AP(3), Deadly(3)), Heavy Flamer (12", A1, AP(1), Blast(3), Reliable)`,
  },
  {
    id: 'human_inquisition',
    name: 'Human Inquisition',
    skirmish: `++ Human Inquisition - Firefight Demo [GFF 300pts] [6 Units] ++

Inquisitor Lord [1] Q3+ D3+ | 80pts | Hero, Tough(3)
Energy Sword (A3, AP(2)), Hand Flamer (12", A1, Blast(3), Reliable)

Inquisition Enforcer [1] Q4+ D3+ | 45pts
Shock Baton (A2, AP(1)), Heavy Pistol (12", A1, AP(1))

Sanctioned Psyker [1] Q4+ D5+ | 50pts | Flying, Caster(2)
Psychic Bolt (18", A2, AP(2)), Force Staff (A1, AP(1))

Vindicare Sniper [1] Q3+ D4+ | 55pts | Scout, Stealth
Heavy Sniper Rifle (36", A1, AP(2), Deadly(3), Reliable), CCW (A1)

Death Cult Assassin [1] Q3+ D4+ | 40pts | Fast, Strider
Dual Toxin Blades (A4, Poison)

Flagellant [1] Q5+ D6+ | 30pts | Furious, Regeneration
Dual Barbed Whips (A4)`,
    full: `++ Human Inquisition - Full Scale Demo [GF 1000pts] [6 Units] ++

Inquisition Troopers [5] Q4+ D4+ | 125pts
4x Heavy Shotgun (12", A2, AP(1)), Plasma Gun (24", A1, AP(4)), 5x CCW (A1)

Inquisition APC [1] Q4+ D2+ | 175pts | Fast, Impact(3), Tough(6), Transport(11)
Turret Heavy Flamer (12", A2, AP(1), Blast(3), Reliable)

Crusader Henchmen [3] Q4+ D3+ | 150pts | Tough(3)
3x Energy Sword (A3, AP(2))

Combat Servitors [3] Q4+ D3+ | 155pts | Tough(3), Relentless
3x Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 3x Steel Claw (A2, AP(2))

Inquisition Walker [1] Q4+ D2+ | 180pts | Fear(1), Tough(9)
Gatling Cannon (24", A6, AP(1)), Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), Stomp (A3, AP(1))

Inquisition Chem-Tank [1] Q4+ D2+ | 215pts | Impact(6), Tough(12)
Acid Chem-Cannon (24", A2, AP(2), Blast(3), Poison), Dozer Ram (A4, AP(2))`,
  },
  {
    id: 'eternal_dynasty',
    name: 'Eternal Dynasty',
    skirmish: `++ Eternal Dynasty - Firefight Demo [GFF 300pts] [6 Units] ++

Dynasty Leader [1] Q3+ D3+ | 75pts | Hero, Tough(3)
Energy Katana (A3, AP(2)), Pulse Pistol (12", A2, AP(1))

Dynasty Warrior [1] Q4+ D4+ | 35pts
Pulse Carbine (18", A2, AP(1)), CCW (A1)

Royal Guard [1] Q3+ D3+ | 50pts | Tough(3)
Energy Naginata (A2, AP(2), Rending), Pulse Pistol (12", A1)

Dynasty Ninja [1] Q3+ D4+ | 45pts | Fast, Scout, Stealth
Dual Energy Daggers (A4, AP(1))

Dynasty Sniper [1] Q3+ D4+ | 45pts | Stealth
Rail-Sniper Rifle (30", A1, AP(2), Reliable), CCW (A1)

Winged Guard [1] Q4+ D4+ | 50pts | Flying, Fast
Twin Energy Blades (A3, AP(1)), Pulse Pistol (12", A1)`,
    full: `++ Eternal Dynasty - Full Scale Demo [GF 1000pts] [6 Units] ++

Dynasty Warriors [5] Q4+ D4+ | 130pts
5x Pulse Carbine (18", A2, AP(1)), 5x CCW (A1)

Dynasty Hover APC [1] Q4+ D2+ | 165pts | Fast, Impact(3), Tough(6), Transport(11)
Twin Pulse Cannon (24", A4, AP(1))

Dynasty Jetbikes [3] Q4+ D3+ | 170pts | Flying, Fast, Impact(1), Tough(3)
3x Twin Pulse Rifle (24", A2, AP(1)), 3x Energy Blade (A2, AP(1))

ONI Heavy Suits [3] Q3+ D2+ | 175pts | Tough(3), Furious
3x Energy Kanabo (A3, AP(2)), 3x Shoulder Pulse Gun (18", A2, AP(1))

Dynasty Spider Artillery [1] Q4+ D2+ | 170pts | Tough(9), Relentless
Dual Plasma Mortar (36", A2, AP(2), Blast(3), Indirect), Stomp (A2, AP(1))

Dynasty Hover Tank [1] Q3+ D2+ | 190pts | Fast, Impact(6), Tough(12)
Heavy Rail-Cannon (36", A1, AP(4), Deadly(3)), Pulse Array (18", A4, AP(1))`,
  },
  {
    id: 'daemons_of_war',
    name: 'Daemons of War',
    skirmish: `++ Daemons of War - Firefight Demo [GFF 300pts] [6 Units] ++

War Harbinger [1] Q3+ D3+ | 80pts | Hero, Tough(3), Warbound, Fast
Dual Flaming Axes (A4, AP(2))

Blood Warrior [1] Q4+ D4+ | 35pts | Warbound, Furious
Hellblade (A3, AP(1))

Blood Whipper [1] Q4+ D4+ | 45pts | Warbound, Fast
Hell-Whip (12", A3, AP(1)), Whip Lash (A2, AP(1))

War Fury [1] Q4+ D5+ | 45pts | Warbound, Flying, Fast
Flame Claws (A3, AP(1))

Blood Hound [1] Q4+ D4+ | 40pts | Warbound, Fast, Strider
Rending Jaws (A3, AP(1), Rending)

War Spawn [1] Q4+ D4+ | 55pts | Warbound, Tough(3), Fear(1)
Chaotic Flame Axes (A4, AP(2))`,
    full: `++ Daemons of War - Full Scale Demo [GF 1000pts] [6 Units] ++

Blood Warriors [5] Q4+ D4+ | 135pts | Warbound, Furious
5x Hellblade (A2, AP(1))

Blood Hounds [5] Q4+ D4+ | 130pts | Warbound, Fast, Strider
5x Rending Jaws (A2, AP(1), Rending)

Juggernaut Riders [3] Q3+ D2+ | 190pts | Warbound, Fast, Impact(2), Tough(3)
3x Hellblade (A3, AP(2))

War Furies [5] Q4+ D5+ | 140pts | Warbound, Flying, Fast
5x Flame Claws (A2, AP(1))

Skull Cannon Wagon [1] Q4+ D2+ | 180pts | Warbound, Impact(6), Tough(9)
Skull Artillery Cannon (30", A2, AP(2), Blast(3)), Iron Wheels (A3, AP(1))

Avatar of War [1] Q3+ D2+ | 225pts | Warbound, Flying, Fear(2), Tough(12)
Hellfire Breath (12", A2, AP(2), Blast(3), Reliable), Blazing Titan Axe (A6, AP(3))`,
  },
  {
    id: 'soul_snatcher_cults',
    name: 'Soul-Snatcher Cults',
    skirmish: `++ Soul-Snatcher Cults - Firefight Demo [GFF 300pts] [6 Units] ++

Cult Leader [1] Q4+ D5+ | 65pts | Hero, Tough(3), Caster(2)
Psychic Staff Bolt (18", A2, AP(2)), Cult Pistol (12", A1), Staff (A2, AP(1))

Neophyte Minions [2] Q5+ D5+ | 45pts
2x Mining Rifle (24", A2), 2x CCW (A1)

Cult Hitman [1] Q3+ D5+ | 50pts | Scout, Stealth
Heavy Pistol (12", A3, AP(1)), Dual Toxin Blades (A3, Poison)

Acolyte Hybrid [1] Q4+ D5+ | 40pts | Fast, Furious
Cult Pistol (12", A1), Rending Claws (A3, AP(2))

Neophyte Biker [1] Q4+ D4+ | 45pts | Fast, Scout, Tough(3)
Scoped Rifle (24", A2, AP(1)), CCW (A2)

Mutant Brute [1] Q4+ D4+ | 55pts | Tough(3), Furious
Heavy Mining Pick (A2, AP(3))`,
    full: `++ Soul-Snatcher Cults - Full Scale Demo [GF 1000pts] [6 Units] ++

Neophyte Minions [5] Q5+ D5+ | 110pts
4x Mining Rifle (24", A1), Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 5x CCW (A1)

Light Cult APC [1] Q4+ D2+ | 155pts | Fast, Impact(3), Tough(6), Transport(11)
Turret Heavy Flamer (12", A2, AP(1), Blast(3), Reliable)

Soul-Snatchers [5] Q3+ D4+ | 165pts | Fast, Strider
5x Reaping Claws (A3, AP(2), Rending)

Neophyte Quadbikes [3] Q4+ D4+ | 155pts | Fast, Impact(1), Tough(3)
3x Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 3x CCW (A2)

Light Mining Walker [1] Q4+ D2+ | 170pts | Strider, Tough(9)
Mining Laser (36", A1, AP(3), Deadly(3)), Stomp (A3, AP(1))

Grinder Mining Truck [1] Q4+ D2+ | 245pts | Fast, Impact(6), Tough(12), Transport(6)
Seismic Cannon (24", A2, AP(2), Blast(3)), Rock-Grinder Drill (A4, AP(3))`,
  },
  {
    id: 'infected_colonies',
    name: 'Infected Colonies',
    skirmish: `++ Infected Colonies - Firefight Demo [GFF 300pts] [6 Units] ++

Hybrid Elite Leader [1] Q3+ D4+ | 75pts | Hero, Tough(3), Regeneration
Mutated Scythe Claws (A4, AP(2), Rending)

Infected Zombies [3] Q5+ D6+ | 45pts | Slow, Regeneration
3x Toxic Claws (A2, Poison)

Infected Runner [1] Q4+ D5+ | 35pts | Fast, Furious
Bloody Claws (A3, AP(1))

Infected Soldier [1] Q5+ D5+ | 40pts
Corroded Carbine (18", A2, Poison), CCW (A1)

Infected Bug-Hound [1] Q4+ D4+ | 45pts | Fast, Strider
Acid Jaws (A3, AP(1), Poison)

Hybrid Elite [1] Q4+ D4+ | 60pts | Scout, Stealth
Scoped Spore Rifle (24", A2, AP(1)), Claws (A2)`,
    full: `++ Infected Colonies - Full Scale Demo [GF 1000pts] [6 Units] ++

Infected Soldiers [5] Q5+ D5+ | 115pts
4x Corroded Carbine (18", A2), Spore Flamer (12", A1, Blast(3), Poison), 5x CCW (A1)

Infected Bug-Swarms [3] Q5+ D6+ | 110pts | Flying, Fast, Tough(3)
3x Parasitic Swarm (A3, Poison)

Infected Brutes [3] Q4+ D3+ | 175pts | Tough(3), Regeneration
3x Swollen Toxic Fists (A3, AP(2), Poison)

Recon Buggy [1] Q4+ D2+ | 145pts | Fast, Impact(3), Tough(6)
Heavy Machinegun (30", A4, AP(1))

Sentinel Infected Walker [1] Q4+ D2+ | 195pts | Fear(1), Tough(9), Regeneration
Spore Grenade Launcher (24", A2, AP(1), Blast(3), Poison), Stomp (A3, AP(1))

Destroyer Tank [1] Q4+ D2+ | 260pts | Impact(6), Tough(12), Regeneration
Twin Spore Cannons (30", A2, AP(2), Blast(3), Poison), Spiked Ram (A4, AP(2))`,
  },
  {
    id: 'rebel_guerrillas',
    name: 'Rebel Guerrillas',
    skirmish: `++ Rebel Guerrillas - Firefight Demo [GFF 300pts] [6 Units] ++

Rebel Leader [1] Q3+ D4+ | 70pts | Hero, Tough(3)
Energy Saber (A3, AP(2)), Heavy Pistol (12", A2, AP(1))

Ursid Rebel [1] Q4+ D4+ | 40pts
Scoped Carbine (24", A2), CCW (A1)

Locust Striker [1] Q4+ D4+ | 45pts | Flying, Fast
Assault Pistol (12", A2, AP(1)), Shield Bash (A2)

Iguanoid Sniper [1] Q3+ D5+ | 50pts | Scout, Stealth
Sniper Rifle (30", A1, AP(1), Reliable), CCW (A1)

Squamatian Veteran [1] Q3+ D3+ | 45pts
Shredder Pistol (12", A2, Rending), Plasma Sword (A2, AP(2))

Simian Shock Troop [1] Q4+ D3+ | 50pts | Tough(3)
Shock Gun (12", A2, AP(2)), Brute Claw (A3, AP(1))`,
    full: `++ Rebel Guerrillas - Full Scale Demo [GF 1000pts] [6 Units] ++

Ursid Rebels [5] Q4+ D4+ | 125pts
4x Carbine (24", A1), Plasma Gun (24", A1, AP(4)), 5x CCW (A1)

Transport Hovercraft [1] Q4+ D2+ | 165pts | Fast, Impact(3), Tough(6), Transport(11)
Heavy Machinegun (30", A4, AP(1))

Kentaurian Cavalry [3] Q4+ D4+ | 155pts | Fast, Impact(2), Tough(3)
3x Energy Glaive (A3, AP(2))

Squamatian Jetbikers [3] Q3+ D4+ | 175pts | Flying, Fast, Impact(1), Tough(3)
3x Twin Shred-Gun (18", A3, Rending), 3x Blade (A2, AP(1))

Rhinokerian Brute [1] Q4+ D2+ | 170pts | Fear(1), Tough(9), Furious
Hydraulic Fists (A6, AP(3))

Anti-Grav Battle Tank [1] Q3+ D2+ | 210pts | Fast, Impact(6), Tough(12)
Turret Battle Cannon (36", A2, AP(2), Blast(3)), Twin Hull Shredders (18", A4, Rending)`,
  },
  {
    id: 'alien_hives',
    name: 'Alien Hives',
    skirmish: `++ Alien Hives - Firefight Demo [GFF 300pts] [6 Units] ++

Prime Warrior [1] Q3+ D3+ | 75pts | Hero, Tough(3), Strider
Twin Rending Claws (A4, AP(2), Rending)

Shooter Grunts [3] Q5+ D5+ | 40pts | Strider
3x Spine-Rifle (18", A2), 3x Claws (A1)

Assault Grunts [3] Q5+ D5+ | 40pts | Fast, Strider
3x Scythe Talons (A2, AP(1))

Hive Warrior [1] Q4+ D3+ | 55pts | Tough(3), Strider
Bio-Cannon (24", A2, AP(1), Poison), Shield Bash (A2)

Shadow Leaper [1] Q3+ D4+ | 55pts | Fast, Scout, Stealth, Strider
Mantis Scything Blades (A4, AP(2))

Synapse Beast [1] Q4+ D4+ | 35pts | Flying, Caster(2)
Psychic Blast (18", A1, AP(2), Blast(3)), Toxin Whips (A2, Poison)`,
    full: `++ Alien Hives - Full Scale Demo [GF 1000pts] [6 Units] ++

Assault Grunts [5] Q5+ D5+ | 95pts | Fast, Strider
5x Scythe Talons (A2, AP(1))

Hive Warriors [3] Q4+ D3+ | 155pts | Tough(3), Strider
3x Bio-Cannon (24", A2, AP(1), Poison), 3x Claws (A2, AP(1))

Hive Lord [1] Q3+ D2+ | 195pts | Hero, Flying, Fear(2), Tough(9)
Four Bone Swords (A6, AP(2), Rending), Bio-Plasma Scream (12", A2, AP(2))

Mortar Beast [1] Q4+ D2+ | 165pts | Tough(9), Relentless
Dorsal Bio-Mortar (36", A2, AP(2), Blast(3), Indirect), Claws (A2)

Carnivo-Rex [1] Q3+ D2+ | 190pts | Fear(2), Impact(6), Tough(12)
Colossal Smashing Claws (A6, AP(3))

Rapacious Beast [1] Q3+ D3+ | 200pts | Flying, Fast, Fear(2), Tough(9)
Toxic Dragon Breath (18", A2, AP(2), Blast(3), Poison), Swooping Talons (A4, AP(2))`,
  },
];

export interface RandomDemoPair {
  playerName: string;
  aiName: string;
  playerRoster: string;
  aiRoster: string;
  pairKey: string;
}

export function pickRandomDemoPair(
  scale: 'skirmish' | 'full',
  lastPairKey = '',
  rng: () => number = Math.random,
): RandomDemoPair {
  const pool = FACTION_DEMO_PRESETS;
  let playerIdx = Math.floor(rng() * pool.length);
  let aiIdx = Math.floor(rng() * (pool.length - 1));
  if (aiIdx >= playerIdx) aiIdx += 1;

  // Avoid repeating the exact same pair on consecutive clicks
  for (let attempt = 0; attempt < 4; attempt++) {
    const key = `${pool[playerIdx].id}__${pool[aiIdx].id}`;
    if (key !== lastPairKey) break;
    playerIdx = Math.floor(rng() * pool.length);
    aiIdx = Math.floor(rng() * (pool.length - 1));
    if (aiIdx >= playerIdx) aiIdx += 1;
  }

  const player = pool[playerIdx];
  const ai = pool[aiIdx];
  return {
    playerName: player.name,
    aiName: ai.name,
    playerRoster: scale === 'skirmish' ? player.skirmish : player.full,
    aiRoster: scale === 'skirmish' ? ai.skirmish : ai.full,
    pairKey: `${player.id}__${ai.id}`,
  };
}
