export interface FactionDemoPreset {
  id: string;
  name: string;
  skirmish: string;
  full: string;
}

export const DEMO_SKIRMISH_PLAYER = `++ Blessed Sisters - Firefight Demo [GFF 600pts] [7 Units] ++

High Sister [1] Q4+ D4+ | 115pts | Devout, Hero, Tough(9)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A6)

Warrior Sister [1] Q4+ D4+ | 45pts | Devout, Tough(3)
1x Battle Rifle (24", A2), 1x Strike (A2)

Protector Sister [1] Q3+ D4+ | 60pts | Armor(3), Devout, Tough(3)
1x Procession Sword (A2, AP(1), Purge)

Vanguard Sniper [1] Q4+ D4+ | 95pts | Devout, Scout, Stealth, Strider, Tough(3)
1x Flame-Sniper Carbine (18", A2, Blast(3), Reliable), 1x Strike (A2)

Assault Sister [1] Q4+ D4+ | 80pts | Devout, Flying, Furious, Tough(3)
1x Pistol (12", A2, Assault), 1x Energy Sword (A2, Rending)

Support Sister [1] Q4+ D4+ | 95pts | Devout, Relentless, Tough(3)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Strike (A2)

Destroyer Sister [1] Q4+ D4+ | 110pts | Armor(3), Devout, Tough(9)
1x Hand Weapon (A6)`;

export const DEMO_SKIRMISH_AI = `++ Orc Marauders - Firefight Demo [GFF 610pts] [7 Units] ++

Orc Leader [1] Q4+ D5+ | 100pts | Bad Shot, Ferocious, Hero, Tough(9)
1x Carbine (18", A4), 1x Heavy Flamer-Mod (12", A2, AP(1), Blast(3), Limited, Reliable), 1x Hand Weapon (A2)

Orc Warrior [1] Q4+ D5+ | 45pts | Bad Shot, Ferocious, Tough(3)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A2)

Jump Pack Orc [1] Q4+ D5+ | 50pts | Bad Shot, Ferocious, Flying, Tough(3)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A2)

Infiltrator Sniper [1] Q4+ D5+ | 55pts | Bad Shot, Ferocious, Scout, Stealth, Strider, Tough(3)
1x Shock-Sniper Carbine (18", A1, Deadly(2), Reliable, Shred), 1x Strike (A2)

Veteran Specialist [1] Q3+ D4+ | 90pts | Bad Shot, Ferocious, Relentless, Tough(3)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Strike (A2)

Ultra Veteran [1] Q3+ D4+ | 125pts | Bad Shot, Ferocious, Tough(9)
1x Carbine (18", A4), 1x Heavy Flamer-Mod (12", A2, AP(1), Blast(3), Limited, Reliable), 1x Hand Weapon (A2)

Berserker Beast Rider [1] Q4+ D6+ | 145pts | Armor(5), Bounding, Ferocious, Impact(4), Protected, Strider, Tough(9)
1x Berserker Lance (A2, Thrust)`;

export const DEMO_FULL_PLAYER = `++ Blessed Sisters - Demo Pełna Skala [GF 1240pts] [7 Units] ++

Celestial High Sister [1] Q3+ D4+ | 65pts | Armor(3), Devout, Hero, Tough(3)
1x Hand Weapon (A3)

Warrior Sisters [5] Q4+ D4+ | 90pts | Devout
5x Battle Rifles (24", A1), 5x Strikes (A1)

Assault Sisters [5] Q4+ D4+ | 160pts | Devout, Flying, Furious
5x Pistols (12", A1, Assault), 5x Energy Swords (A1, Rending)

Biker Sisters [3] Q4+ D4+ | 150pts | Devout, Fast, Tough(3)
3x Bike-Rifles (24", A2), 3x Energy Lances (A1, Thrust)

APC [1] Q4+ D3+ | 150pts | Devout, Fast, Tough(6), Transport(11)
1x Hull Burst Cyclic Rifle (18", A3, Ignores Cover, Surge), 1x Overrun (A2, Thrust)

Assault Walker [1] Q4+ D3+ | 255pts | Devout, Fear(2), Fearless, Regeneration, Scout, Tough(9)
1x Dual Walker Flails (A2, AP(1), Blast(3)), 1x Stomp (A3, AP(1))

Battle Tank [1] Q4+ D2+ | 370pts | Devout, Fast, Tough(12)
1x Battle Cannon (30", A2, AP(1), Blast(3)), 1x Hull Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Sponson Heavy Flamers (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A4, Thrust)`;

export const DEMO_FULL_AI = `++ Orc Marauders - Demo Pełna Skala [GF 1290pts] [8 Units] ++

Ultra Veteran Leader [1] Q3+ D4+ | 110pts | Bad Shot, Ferocious, Hero, Tough(6)
1x Burst Carbine (18", A4), 1x Heavy Flamer-Mod (12", A1, AP(1), Blast(3), Limited, Reliable), 1x Hand Weapon (A2)

Berserkers [5] Q4+ D6+ | 80pts | Defense(5), Ferocious, Protected, Strider
5x Berserker Spears (A1, Counter)

Jump Pack Orcs [5] Q4+ D5+ | 105pts | Bad Shot, Ferocious, Flying
5x Pistols (12", A1, Assault), 5x Hand Weapons (A1)

Orc Bikers [3] Q4+ D5+ | 150pts | Bad Shot, Fast, Ferocious, Tough(3)
3x Bike-Guns (24", A2), 3x Pistols (12", A1, Assault), 3x Hand Weapons (A1)

Ultra Veterans [3] Q3+ D4+ | 155pts | Bad Shot, Ferocious, Tough(3)
3x Carbines (18", A2), 3x Heavy Flamer-Mods (12", A1, AP(1), Blast(3), Limited, Reliable), 3x Hand Weapons (A1)

Truck [1] Q4+ D3+ | 155pts | Fast, Ferocious, Tough(6), Transport(11)
1x Pintle Burst Carbine (9", A4, Assault), 1x Overrun (A2, Thrust)

Assault Buggy [1] Q4+ D3+ | 210pts | Fast, Ferocious, Tough(9)
1x Shock Launcher (18", A2, Blast(3), Shred), 1x Jump-Rocket Pod (18", A1, AP(1), Blast(3), Indirect), 1x Overrun (A3, Thrust)

Combat Walker [1] Q4+ D2+ | 325pts | Fear(2), Ferocious, Tough(12)
1x Stomp (A4, AP(1)), 2x Walker Combat Claws (A4, AP(2))`;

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
    skirmish: `++ Human Defense Force - Firefight Demo [GFF 600pts] [7 Units] ++

Company Leader [1] Q4+ D5+ | 100pts | Hero, Hold the Line, Tough(9)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A6)

Infantry Squad [3] Q5+ D5+ | 85pts | Hold the Line, Tough(3)
3x Battle Rifles (24", A2), 3x Strikes (A2)

Storm Trooper [1] Q4+ D4+ | 50pts | Hold the Line, Strider, Tough(3)
1x Heavy Rifle (18", A2, AP(1)), 1x Strike (A2)

Sapper [1] Q5+ D5+ | 50pts | Hold the Line, Relentless, Tough(3)
1x Grenade Launcher (24", A2, Blast(3)), 1x Strike (A2)

Sniper [1] Q5+ D5+ | 75pts | Hold the Line, Scout, Stealth, Tough(3)
1x Wrecker-Sniper Carbine (18", A2, Deadly(2), Ignores Cover, Reliable, Fracture), 1x Strike (A2)

Weapon Team [1] Q5+ D5+ | 95pts | Hold the Line, Tough(9)
1x Heavy Machinegun (30", A6, AP(1)), 1x Strike (A2)

OGRE Robot [1] Q4+ D4+ | 145pts | Defense(3), Fearless, Furious, Hold the Line, Tough(9)
1x Shock Baton (A2, AP(1), Blast(3))`,
    full: `++ Human Defense Force - Demo Pełna Skala [GF 1300pts] [8 Units] ++

Company Leader [1] Q4+ D5+ | 45pts | Hero, Hold the Line, Tough(3)
1x Pistol (12", A1, Assault), 1x Hand Weapon (A3)

Infantry Squad [10] Q5+ D5+ | 110pts | Hold the Line
10x Battle Rifles (24", A1), 10x Strikes (A1)

Storm Troopers [5] Q4+ D4+ | 95pts | Hold the Line, Strider
5x Heavy Rifles (18", A1, AP(1)), 5x Strikes (A1)

Snipers [3] Q5+ D5+ | 70pts | Hold the Line, Scout, Stealth
3x Wrecker-Sniper Carbines (18", A2, Ignores Cover, Fracture, Takedown), 3x Strikes (A1)

OGRE Robots [3] Q4+ D4+ | 165pts | Defense(3), Fearless, Furious, Hold the Line, Tough(3)
3x Shock Batons (A1, AP(1), Blast(3))

Light APC [1] Q4+ D3+ | 145pts | Fast, Hold the Line, Tough(6), Transport(11)
1x Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A2, Thrust)

Combat Walker [1] Q4+ D2+ | 325pts | Fear(2), Fortified, Furious, Hold the Line, Tough(12)
1x Stomp (A4, AP(1)), 1x Walker Sword (A4, Rending)

Battle Tank [1] Q4+ D2+ | 345pts | Fast, Hold the Line, Tough(12)
1x Ion Cannon (30", A3, Blast(3), Shred), 1x Sponson Heavy Flamers (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A4, Thrust)`,
  },
  {
    id: 'dark_brothers',
    name: 'Dark Brothers (Carcharodons)',
    skirmish: `++ Dark Brothers - Firefight Demo [GFF 615pts] [5 Units] ++

Dark Master Brother [1] Q3+ D3+ | 185pts | Darkborn, Fearless, Hero, Tough(9)
1x Flamer Pistol (6", A2, Ignores Cover, Reliable, Assault), 1x Hand Weapon (A6)

Dark Pathfinder Sniper [1] Q4+ D4+ | 70pts | Darkborn, Fearless, Scout, Stealth, Strider, Tough(3)
1x Anti-Matter-Sniper Carbine (24", A1, AP(1), Deadly(2), Reliable, Smash), 1x Strike (A2)

Dark Assault Brother [1] Q3+ D3+ | 75pts | Darkborn, Fearless, Tough(3)
1x Heavy Pistol (9", A2, AP(1), Assault), 1x Hand Weapon (A2)

Dark Support Brother [1] Q3+ D3+ | 105pts | Darkborn, Fearless, Relentless, Tough(3)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Strike (A2)

Dark Destroyer [1] Q3+ D3+ | 180pts | Darkborn, Fearless, Tough(9)
1x Assault Cyclic Rifle (9", A2, Ignores Cover, Assault, Surge), 1x Hand Weapon (A6)`,
    full: `++ Dark Brothers - Demo Pełna Skala [GF 1280pts] [7 Units] ++

Dark Master Brother [1] Q3+ D3+ | 85pts | Darkborn, Fearless, Hero, Tough(3)
1x Flamer Pistol (6", A1, Ignores Cover, Reliable, Assault), 1x Hand Weapon (A3)

Dark Battle Brothers [5] Q3+ D3+ | 135pts | Darkborn, Fearless
5x Heavy Rifles (18", A1, AP(1)), 5x Strikes (A1)

Dark Assault Brothers [5] Q3+ D3+ | 155pts | Darkborn, Fearless
5x Heavy Pistols (9", A1, AP(1), Assault), 5x Hand Weapons (A1)

Dark Heavy Exo-Suit [1] Q3+ D3+ | 140pts | Darkborn, Fear(1), Fearless, Tough(6)
1x Dual Fists (A4), 1x Stomp (A2, AP(1))

Dark Support Bike [1] Q3+ D3+ | 170pts | Darkborn, Fast, Fearless, Tough(6)
1x Bike-Rifle (24", A3), 1x Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Strike (A2)

Dark APC [1] Q3+ D3+ | 190pts | Darkborn, Fast, Fearless, Tough(6), Transport(11)
1x Burst Cyclic Rifle (18", A3, Ignores Cover, Surge), 1x Overrun (A2, Thrust)

Dark Combat Walker [1] Q3+ D2+ | 405pts | Darkborn, Fear(2), Fearless, Tough(12)
1x Stomp (A4, AP(1)), 2x Walker Combat Fists (A4, AP(2))`,
  },
  {
    id: 'human_inquisition',
    name: 'Human Inquisition',
    skirmish: `++ Human Inquisition - Firefight Demo [GFF 610pts] [7 Units] ++

Inquisitor [1] Q3+ D3+ | 205pts | Hero, Inquisitorial Agent, Tough(9)
1x Flamer (12", A2, Blast(3), Reliable), 1x Hand Weapon (A2)

Breacher Guard [1] Q5+ D5+ | 40pts | Inquisitorial Agent, Tough(3)
1x Battle Rifle (24", A2), 1x Strike (A2)

Riot Judge [1] Q4+ D4+ | 45pts | Fortified, Inquisitorial Agent, Tough(3)
1x Riot Baton (A2)

Acolyte Henchman [1] Q5+ D5+ | 50pts | Fearless, Inquisitorial Agent, Tough(3)
1x Battle Rifle (24", A2), 1x Strike (A2)

Psychic Henchman [1] Q5+ D5+ | 70pts | Caster Group(1), Inquisitorial Agent, Tough(3)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A2)

Crusader Henchman [1] Q4+ D4+ | 85pts | Fortified, Inquisitorial Agent, Tough(3)
1x Needle Sword (A6, Bane)

Cyborg Henchman [1] Q4+ D4+ | 115pts | Inquisitorial Agent, Relentless, Slow, Tough(3)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Cyborg Claw (A2)`,
    full: `++ Human Inquisition - Demo Pełna Skala [GF 1275pts] [8 Units] ++

Inquisitor [1] Q3+ D3+ | 95pts | Hero, Inquisitorial Agent, Tough(3)
1x Flamer (12", A1, Blast(3), Reliable), 1x Hand Weapon (A1)

Acolyte Henchmen [3] Q5+ D5+ | 55pts | Fearless, Inquisitorial Agent
3x Battle Rifles (24", A1), 3x Strikes (A1)

Breacher Guard [10] Q5+ D5+ | 155pts | Inquisitorial Agent
10x Battle Rifles (24", A1), 10x Strikes (A1)

Crusader Henchmen [3] Q4+ D4+ | 95pts | Fortified, Inquisitorial Agent
3x Needle Swords (A3, Bane)

Surveillance Ministry Assassin [1] Q3+ D4+ | 220pts | Evasive, Hero, Inquisitorial Agent, Scout, Strider, Takedown Shot(1), Tough(3)
1x Heavy Sniper Rifle (36", A1, AP(2), Deadly(3), Takedown), 1x Strike (A1)

Transport Vehicle [1] Q4+ D3+ | 205pts | Fast, Inquisitorial Agent, Tough(6), Transport(11)
1x Turret Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A2, Thrust)

Combat Walker [1] Q4+ D3+ | 185pts | Fear(1), Inquisitorial Agent, Tough(6)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Stomp (A2, AP(1))

Combat Vehicle [1] Q4+ D3+ | 265pts | Fast, Inquisitorial Agent, Tough(9)
1x Acid Launcher (18", A2, Blast(3), Bane), 1x Hull Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A3, Thrust)`,
  },
  {
    id: 'eternal_dynasty',
    name: 'Eternal Dynasty',
    skirmish: `++ Eternal Dynasty - Firefight Demo [GFF 605pts] [7 Units] ++

Dynasty Leader [1] Q3+ D4+ | 145pts | Clan Warrior, Hero, Tough(9)
1x Dual Ninja Sickles (A8, Bane)

Warrior [1] Q4+ D4+ | 50pts | Clan Warrior, Tough(3)
1x Carbine (18", A4), 1x Strike (A2)

Attack Drone [1] Q4+ D4+ | 50pts | Clan Warrior, Strider, Tough(3)
1x Drone Toxin Gun (18", A2, Bane), 1x Strike (A2)

Scout [1] Q4+ D5+ | 55pts | Clan Warrior, Scout, Tough(3)
1x Carbine (18", A4), 1x Strike (A2)

Ninja [1] Q3+ D5+ | 70pts | Ambush, Clan Warrior, Stealth, Teleport, Tough(3)
1x Dual Ninja Sickles (A4, Bane, Imprecise)

Royal Guard [1] Q3+ D4+ | 95pts | Clan Warrior, Regeneration, Tough(3), Versatile Expert
1x Spear-Flame (6", A2, Ignores Cover, Reliable, Assault), 1x Royal Spear (A2, AP(1), Surge)

ONI [1] Q3+ D3+ | 140pts | Clan Warrior, Tough(9)
1x Dual Flame-Fists (12", A2, Blast(3), Reliable), 1x Strike (A2)`,
    full: `++ Eternal Dynasty - Demo Pełna Skala [GF 1270pts] [7 Units] ++

Dynasty Leader [1] Q3+ D4+ | 65pts | Clan Warrior, Hero, Tough(3)
1x Dual Ninja Sickles (A4, Bane)

Cyber Lizards [5] Q4+ D5+ | 60pts | Clan Warrior, Strider
5x Toxin Claws (A1, Bane)

Warriors [5] Q4+ D4+ | 110pts | Clan Warrior
5x Carbines (18", A2), 5x Strikes (A1)

Dynasty APC [1] Q4+ D3+ | 170pts | Clan Warrior, Fast, Strider, Tough(6), Transport(11)
1x Light Hull Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A2, Thrust)

Dragon Speeder [1] Q4+ D3+ | 195pts | Clan Warrior, Fast, Strider, Tough(6)
1x Linked Laser Gun Array (18", A4, AP(3), Ignores Cover), 1x Hull Laser Gun (18", A2, AP(3), Ignores Cover), 1x Overrun (A2, Thrust)

Ninja Walker [1] Q3+ D3+ | 260pts | Ambush, Clan Warrior, Fear(2), Stealth, Tough(9)
1x Ninja Sword (A6, Shred), 1x Stomp (A3, AP(1))

Dynasty Tank [1] Q4+ D2+ | 410pts | Clan Warrior, Fast, Strider, Tough(12)
1x Battle Cannon (30", A3, AP(1), Blast(3)), 1x Hull Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A4, Thrust)`,
  },
  {
    id: 'daemons_of_war',
    name: 'Daemons of War',
    skirmish: `++ Daemons of War - Firefight Demo [GFF 600pts] [6 Units] ++

Champion of War [1] Q4+ D4+ | 105pts | Hero, Tough(9), Warbound
1x Dual Hand Weapons (A8)

Blood Whipper [1] Q4+ D4+ | 50pts | Tough(3), Warbound
1x Long Whip (18", A2, Rending), 1x Strike (A2)

Whip-Fury [1] Q5+ D5+ | 50pts | Flying, Scout, Tough(3), Warbound
1x Long Whip (18", A2, Rending), 1x Strike (A2)

Blood Hounds [3] Q4+ D5+ | 110pts | Fast, Tough(3), Warbound
3x Flame Claws (A2, Thrust)

Blood Beast Rider [1] Q4+ D3+ | 140pts | Fast, Impact(4), Tough(9), Warbound
1x Dual Hand Weapons (A4)

War Soul Spawn [1] Q4+ D4+ | 145pts | Scout, Strider, Tough(9), Warbound
1x Flame Axe (A6, Thrust)`,
    full: `++ Daemons of War - Demo Pełna Skala [GF 1310pts] [8 Units] ++

Ascended Harbinger of War [1] Q3+ D2+ | 350pts | Fear(2), Hero, Tough(12), Warbound
2x Heavy Flame Axes (A4, Thrust), 1x Stomp (A4, AP(1))

Blood Warriors [5] Q4+ D4+ | 60pts | Warbound
5x Hand Weapons (A1, Parry(1))

Blood Whippers [5] Q4+ D4+ | 100pts | Warbound
5x Long Whips (18", A1, Rending), 5x Strikes (A1)

War Furies [10] Q5+ D5+ | 130pts | Flying, Scout, Warbound
10x Flame Claws (A1, Thrust)

Blood Beast Riders [3] Q4+ D3+ | 165pts | Fast, Impact(2), Tough(3), Warbound
3x Dual Hand Weapons (A2)

War Soul Spawns [3] Q4+ D4+ | 170pts | Scout, Strider, Tough(3), Warbound
3x Flame Axes (A3, Thrust)

Cannon Wagon [1] Q4+ D3+ | 140pts | Fear(1), Tough(6), Warbound
1x Skull-Shot Cannon (30", A2, AP(1), Blast(3)), 1x Great Beasts (A2, AP(1))

Giant Tri-Hound [1] Q3+ D3+ | 195pts | Fear(1), Tough(9), Warbound
1x Flame Claws (A6, Thrust), 1x Stomp (A3, AP(1))`,
  },
  {
    id: 'soul_snatcher_cults',
    name: 'Soul-Snatcher Cults',
    skirmish: `++ Soul-Snatcher Cults - Firefight Demo [GFF 600pts] [7 Units] ++

Cult Leader [1] Q4+ D5+ | 110pts | Fanatic, Hero, Tough(9)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A6)

Minions [3] Q5+ D5+ | 95pts | Fanatic, Tough(3)
3x Battle Rifles (24", A2), 3x Strikes (A2)

Cult Hitman [1] Q3+ D5+ | 145pts | Fanatic, Hero, Tough(9)
1x Dual Toxin Blades (A8, Bane)

Neophyte Biker [1] Q4+ D5+ | 45pts | Fanatic, Fast, Tough(3)
1x Battle Rifle (24", A2), 1x Strike (A2)

Acolyte [1] Q4+ D5+ | 50pts | Fanatic, Strider, Tough(3)
1x Pistol (12", A2, Assault), 1x Razor Claws (A2)

Mutant Brute [1] Q3+ D4+ | 55pts | Fanatic, Regeneration, Tough(3)
1x Brute Blade (A2, Rending)

Minion Weapon Team [1] Q5+ D5+ | 100pts | Fanatic, Tough(9)
1x Heavy Machinegun (30", A6, AP(1)), 1x Strike (A2)`,
    full: `++ Soul-Snatcher Cults - Demo Pełna Skala [GF 1270pts] [7 Units] ++

Supreme Leader [1] Q3+ D4+ | 90pts | Fanatic, Fear(1), Hero, Scout, Strider, Tough(3)
1x Razor Claws (A4)

Minions [10] Q5+ D5+ | 120pts | Fanatic
10x Battle Rifles (24", A1), 10x Strikes (A1)

Soul-Snatchers [5] Q3+ D4+ | 120pts | Fanatic, Scout, Strider
5x Reaping Claws (A1, AP(1), Reap)

Light APC [1] Q4+ D3+ | 150pts | Fanatic, Fast, Tough(6), Transport(11)
1x Turret Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A2, Thrust)

Light Walker [1] Q4+ D3+ | 140pts | Fanatic, Fear(1), Tough(6)
1x Heavy Flamer (12", A2, AP(1), Blast(3), Reliable), 1x Stomp (A2, AP(1))

Grinder Truck [1] Q4+ D3+ | 295pts | Fanatic, Fast, Strider, Tough(9), Transport(6)
1x Pintle Heavy Machinegun (15", A3, AP(1), Assault), 1x Great Grinder (A3, AP(4), Deadly(3))

Battle Tank [1] Q4+ D2+ | 355pts | Fanatic, Fast, Tough(12)
1x Ion Cannon (30", A3, Blast(3), Shred), 1x Sponson Heavy Flamers (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A4, Thrust)`,
  },
  {
    id: 'infected_colonies',
    name: 'Infected Colonies',
    skirmish: `++ Infected Colonies - Firefight Demo [GFF 590pts] [7 Units] ++

Infected Leader [1] Q5+ D5+ | 80pts | Hero, Infected, Tough(9)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A6)

Infected Soldiers [3] Q5+ D5+ | 110pts | Infected, Tough(3)
3x Carbines (18", A4), 3x Strikes (A2)

Infected Runners [3] Q5+ D6+ | 95pts | Fearless, Infected, Strider, Tough(3)
3x Infected Claws (A2, Bane)

Hybrid Warrior [1] Q3+ D4+ | 55pts | Ambush, Infected, Strider, Tough(3)
1x Infected Claws (A2, Bane)

Hybrid Elite [1] Q3+ D4+ | 60pts | Infected, Strider, Tough(3)
1x Battle Rifle (24", A2), 1x Strike (A2)

Infected Bug-Raven [1] Q5+ D5+ | 85pts | Flying, Infected, Tough(9)
1x Overwhelming Swarm (A8)

Infected Brute [1] Q4+ D4+ | 105pts | Infected, Tough(9)
1x Dual Infected Fists (A6, Bane)`,
    full: `++ Infected Colonies - Demo Pełna Skala [GF 1270pts] [8 Units] ++

Hybrid Elite Leader [1] Q3+ D4+ | 75pts | Hero, Infected, Strider, Tough(3)
1x Great Infected Claws (A4, Bane)

Infected Soldiers [5] Q5+ D5+ | 80pts | Infected
5x Carbines (18", A2), 5x Strikes (A1)

Hybrid Elites [5] Q3+ D4+ | 120pts | Infected, Strider
5x Battle Rifles (24", A1), 5x Strikes (A1)

Infected Bug-Ravens [3] Q5+ D5+ | 100pts | Flying, Infected, Tough(3)
3x Overwhelming Swarms (A4)

Recon Buggy [1] Q4+ D3+ | 140pts | Fast, Infected, Tough(6), Transport(6)
1x Heavy Machinegun (30", A3, AP(1)), 1x Overrun (A2, Thrust)

Sentinel Walker [1] Q4+ D3+ | 130pts | Fear(1), Infected, Strider, Tough(6)
1x Grenade Launcher (24", A2, Blast(3)), 1x Stomp (A2, AP(1))

Great Combat Beast [1] Q3+ D3+ | 270pts | Fear(2), Infected, Tough(12)
2x Great Putrid Fists (A4, Bane), 1x Stomp (A4, AP(1))

Destroyer Tank [1] Q4+ D2+ | 355pts | Infected, Strider, Tough(12)
1x Spore Cannon (24", A3, AP(1), Blast(3), Decimate), 1x Hull Heavy Flamer (12", A1, AP(1), Blast(3), Reliable), 1x Overrun (A4, Thrust)`,
  },
  {
    id: 'rebel_guerrillas',
    name: 'Rebel Guerrillas',
    skirmish: `++ Rebel Guerrillas - Firefight Demo [GFF 610pts] [6 Units] ++

Rebel Leader [1] Q5+ D5+ | 80pts | Guerrilla, Hero, Tough(9)
1x Pistol (12", A2, Assault), 1x Hand Weapon (A6)

Ursid Rebels [3] Q5+ D6+ | 95pts | Guerrilla, Tough(3)
3x Carbines (18", A4), 3x Strikes (A2)

Iguanoid Sniper [1] Q5+ D5+ | 70pts | Ambushing Piercing Shot, Guerrilla, Tough(3)
1x Cluster-Nade Sniper Carbine (18", A4, AP(1), Precise, Reap), 1x Strike (A2)

Kentaurian Cavalry [1] Q4+ D4+ | 50pts | Fast, Guerrilla, Impact(2), Tough(3)
1x Kentaurian Glaive (A2, Thrust)

Simian Shock Troop [1] Q4+ D4+ | 140pts | Furious, Guerrilla, Tough(9)
1x Shock Gun (9", A2, Assault, Shred), 1x Dual Brute Claws (A6, Bane)

Squamatian Guard [1] Q3+ D4+ | 175pts | Guerrilla, Tough(9)
1x Shredder Pistol (9", A2, Rending, Assault), 1x Plasma Sword (A6, AP(2))`,
    full: `++ Rebel Guerrillas - Demo Pełna Skala [GF 1285pts] [7 Units] ++

Squamatian Veteran [1] Q3+ D4+ | 145pts | Guerrilla, Hero, Tough(6)
1x Burst Shredder Pistol (9", A3, Rending, Assault), 1x Hand Weapon (A6)

Ursid Rebels [10] Q5+ D6+ | 135pts | Guerrilla
10x Carbines (18", A2), 10x Strikes (A1)

Kentaurian Cavalry [5] Q4+ D4+ | 95pts | Fast, Guerrilla, Impact(1)
5x Kentaurian Glaives (A1, Thrust)

Squamatian Jetbikers [3] Q3+ D4+ | 250pts | Fast, Guerrilla, Strider, Tough(3)
3x Shred Bike-Guns (18", A3, Shred), 3x Strikes (A1)

Rhinokerian Brute [1] Q4+ D3+ | 105pts | Fear(1), Guerrilla, Tough(6)
1x Dual Fists (A4), 1x Stomp (A2, AP(1))

Transport Hovercraft [1] Q4+ D3+ | 175pts | Fast, Guerrilla, Strider, Tough(6), Transport(11)
1x Pintle Alternator Gun (9", A3, Ignores Cover, Assault, Surge), 1x Overrun (A2, Thrust)

Anti-Grav Battle Tank [1] Q4+ D2+ | 380pts | Fast, Guerrilla, Strider, Tough(12)
1x Grenade Launcher Cannon (18", A3, AP(1), Blast(3)), 1x Hull Shredder Rifles (18", A3, Rending), 1x Overrun (A4, Thrust)`,
  },
  {
    id: 'alien_hives',
    name: 'Alien Hives',
    skirmish: `++ Alien Hives - Firefight Demo [GFF 605pts] [6 Units] ++

Grunt Veteran [1] Q5+ D5+ | 85pts | Hero, Hive Bond, Strider, Tough(9)
1x Spike-Shooter (12", A2, Assault), 1x Claws (A6)

Assault Grunts [3] Q5+ D5+ | 80pts | Hive Bond, Strider, Tough(3)
3x Toxin Claws (A2, Bane)

Shooter Grunts [3] Q5+ D5+ | 110pts | Hive Bond, Strider, Tough(3)
3x Bio-Ravagers (18", A4), 3x Claws (A2)

Support Grunt [1] Q5+ D5+ | 70pts | Hive Bond, Relentless, Strider, Tough(3)
1x Bug-Spewer Bio-Mortar (24", A2, Blast(3), Indirect), 1x Claws (A2)

Hive Warrior [1] Q4+ D4+ | 95pts | Hive Bond, Tough(9)
1x Dual Smashing Clubs (A2, AP(1), Blast(3))

Synapse Beast [1] Q4+ D4+ | 165pts | Caster Group(1), Hive Bond, Spell Resistance, Tough(9)
1x Synaptic Psy-Blast (24", A2, Blast(3)), 1x Neural Claws (A2, Unstoppable)`,
    full: `++ Alien Hives - Demo Pełna Skala [GF 1280pts] [7 Units] ++

Hive Lord [1] Q3+ D2+ | 330pts | Fear(2), Hero, Hive Bond, Tough(12)
4x Claws (A3)

Assault Grunts [10] Q5+ D5+ | 90pts | Hive Bond, Strider
10x Toxin Claws (A1, Bane)

Hive Warriors [3] Q4+ D4+ | 110pts | Hive Bond, Tough(3)
3x Dual Smashing Clubs (A1, AP(1), Blast(3))

Synapse Beasts [3] Q4+ D4+ | 200pts | Caster Group, Hive Bond, Spell Resistance, Tough(3)
3x Synaptic Psy-Blasts (24", A1, Blast(3)), 3x Neural Claws (A1, Unstoppable)

Invasion Carrier Spore [1] Q4+ D3+ | 130pts | Ambush, Hive Bond, Slow, Tough(6), Transport(11)
1x Bug-Spewer (24", A1, Blast(3)), 1x Stomp (A2, AP(1))

Mortar Beast [1] Q4+ D3+ | 130pts | Fear(1), Hive Bond, Tough(6)
1x Bug-Spewer Bio-Mortar (24", A2, Blast(3), Indirect), 1x Heavy Claws (A2, AP(1))

Carnivo-Rex [1] Q4+ D2+ | 290pts | Fear(2), Hive Bond, Tough(12)
1x Smashing Claws (A3, AP(1), Blast(3)), 1x Stomp (A4, AP(1))`,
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
