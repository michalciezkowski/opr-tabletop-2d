import { getAtlasImage } from './atlas.ts';
import { unitHasRule } from './parser.ts';
import type { ModelToken, TabletopUnit } from './types.ts';

export type MiniatureSpriteKey =
  | 'infantry_ranged'
  | 'infantry_melee'
  | 'heavy_infantry'
  | 'hero'
  | 'flying'
  | 'biker'
  | 'walker'
  | 'tank'
  | 'sister_canoness'
  | 'sister_warrior'
  | 'sister_support'
  | 'sister_assault'
  | 'sister_novice'
  | 'sister_fanatic'
  | 'sister_protector'
  | 'sister_sniper'
  | 'sister_destroyer'
  | 'sister_biker'
  | 'sister_biker_fanatic'
  | 'sister_exosuit'
  | 'sister_apc'
  | 'sister_altar'
  | 'sister_infernal'
  | 'sister_assault_walker'
  | 'sister_support_walker'
  | 'sister_organ_tank'
  | 'sister_battle_tank'
  | 'sister_titan'
  | 'orc_boss'
  | 'orc_boy'
  | 'orc_loota'
  | 'orc_walker'
  | 'orc_berserker'
  | 'orc_jump'
  | 'orc_sniper'
  | 'orc_ultra'
  | 'orc_biker'
  | 'orc_hover_biker'
  | 'orc_beast_rider'
  | 'orc_trike'
  | 'orc_truck'
  | 'orc_buggy'
  | 'orc_beast_rig'
  | 'orc_tank'
  | 'orc_boss_walker'
  | 'orc_titan_beast'
  | 'orc_battle_rig'
  | 'orc_aircraft'
  | 'hdf_commander'
  | 'hdf_infantry'
  | 'hdf_stormtrooper'
  | 'hdf_sniper'
  | 'hdf_weapon_team'
  | 'hdf_ogre'
  | 'hdf_cavalry'
  | 'hdf_artillery'
  | 'hdf_flamer_tank'
  | 'hdf_battle_tank'
  | 'hdf_artillery_tank'
  | 'hdf_superheavy_tank'
  | 'hdf_gunship'
  | 'hdf_fighter'
  | 'hdf_apc'
  | 'hdf_walker'
  | 'dark_master'
  | 'dark_brother'
  | 'dark_assault'
  | 'dark_destroyer'
  | 'dark_pathfinder'
  | 'dark_support'
  | 'dark_biker'
  | 'dark_speeder'
  | 'dark_walker'
  | 'dark_heavy_walker'
  | 'dark_apc'
  | 'dark_battle_tank'
  | 'dark_heavy_tank'
  | 'dark_drop_pod'
  | 'dark_fighter'
  | 'dark_gunship'
  | 'daemon_harbinger'
  | 'daemon_ascended'
  | 'daemon_warrior'
  | 'daemon_whip'
  | 'daemon_fury'
  | 'daemon_hound'
  | 'daemon_juggernaut'
  | 'daemon_spawn'
  | 'daemon_spider_mortar'
  | 'daemon_cannon'
  | 'daemon_drake'
  | 'daemon_titan'
  | 'daemon_avatar'
  | 'daemon_serpent'
  | 'daemon_cerberus'
  | 'daemon_brute'
  | 'dynasty_leader'
  | 'dynasty_royal_guard'
  | 'dynasty_warrior'
  | 'dynasty_ninja'
  | 'dynasty_sniper'
  | 'dynasty_oni'
  | 'dynasty_jetbike'
  | 'dynasty_winged'
  | 'dynasty_oni_walker'
  | 'dynasty_apc'
  | 'dynasty_tank'
  | 'dynasty_spider'
  | 'dynasty_drones'
  | 'dynasty_fighter'
  | 'dynasty_titan'
  | 'dynasty_mech'
  | 'inq_lord'
  | 'inq_enforcer'
  | 'inq_psyker'
  | 'inq_crusader'
  | 'inq_acolyte'
  | 'inq_sniper'
  | 'inq_assassin'
  | 'inq_trooper'
  | 'inq_preacher'
  | 'inq_gunner'
  | 'inq_flagellant'
  | 'inq_servitor'
  | 'inq_blade_assassin'
  | 'inq_walker'
  | 'inq_apc'
  | 'inq_chem_tank'
  | 'cult_patriarch'
  | 'cult_champion'
  | 'cult_hitman'
  | 'cult_leader'
  | 'cult_neophyte'
  | 'cult_biker'
  | 'cult_acolyte'
  | 'cult_mutant'
  | 'cult_snatcher'
  | 'cult_weapon_team'
  | 'cult_quadbike'
  | 'cult_walker'
  | 'cult_apc'
  | 'cult_support_truck'
  | 'cult_grinder'
  | 'cult_tank'
  | 'inf_superior'
  | 'inf_hybrid_leader'
  | 'inf_runner'
  | 'inf_zombie'
  | 'inf_hound'
  | 'inf_soldier'
  | 'inf_hybrid'
  | 'inf_hybrid_elite'
  | 'inf_swarm'
  | 'inf_brute'
  | 'inf_gunner'
  | 'inf_walker'
  | 'inf_great_beast'
  | 'inf_buggy'
  | 'inf_tank'
  | 'inf_gunship'
  | 'rebel_squamatian'
  | 'rebel_simian_champ'
  | 'rebel_leader'
  | 'rebel_ursid'
  | 'rebel_locust'
  | 'rebel_iguanoid'
  | 'rebel_kentaur'
  | 'rebel_simian_shock'
  | 'rebel_simian_biker'
  | 'rebel_squamatian_guard'
  | 'rebel_jetbiker'
  | 'rebel_rhino'
  | 'rebel_attack_bike'
  | 'rebel_hovercraft'
  | 'rebel_tank'
  | 'rebel_dropship'
  | 'gang_leader'
  | 'gang_veteran'
  | 'gang_brute'
  | 'gang_trooper'
  | 'gang_shield'
  | 'gang_sniper'
  | 'gang_tech'
  | 'gang_outrider'
  | 'gang_biker'
  | 'gang_jetbiker'
  | 'gang_duelist'
  | 'gang_loader'
  | 'gang_attack_bike'
  | 'gang_hovercraft'
  | 'gang_tank'
  | 'gang_dropship'
  | 'bro_master'
  | 'bro_brother'
  | 'bro_assault'
  | 'bro_destroyer'
  | 'bro_pathfinder'
  | 'bro_support'
  | 'bro_biker'
  | 'bro_speeder'
  | 'bro_walker'
  | 'bro_heavy_walker'
  | 'bro_apc'
  | 'bro_battle_tank'
  | 'bro_heavy_tank'
  | 'bro_drop_pod'
  | 'bro_fighter'
  | 'bro_gunship'
  | 'hive_lord'
  | 'hive_prime'
  | 'hive_snatcher_lord'
  | 'hive_assault_grunt'
  | 'hive_shooter_grunt'
  | 'hive_spores'
  | 'hive_swarm'
  | 'hive_warrior'
  | 'hive_synapse'
  | 'hive_leaper'
  | 'hive_carrier'
  | 'hive_mortar_beast'
  | 'hive_carnivorex'
  | 'hive_burrower'
  | 'hive_titan'
  | 'hive_rapacious';

export function getDefaultFacing(unit: TabletopUnit): number {
  return unit.side === 'player' ? -Math.PI / 2 : Math.PI / 2;
}

/**
 * Automatically maps any ArmyForge unit/model to one of the 8 grimdark 2.5D standee sprites.
 */
export function classifyMiniatureSpriteKey(
  unit: TabletopUnit,
  model: ModelToken,
): MiniatureSpriteKey {
  const n = unit.name.toLowerCase();
  const isTank =
    unit.transportCapacity !== null ||
    /\b(tank|apc|truck|vehicle|battlewagon|land raider|rhino|chimera|gunship|barge)\b/i.test(n) ||
    (model.maxWounds >= 9 &&
      !unitHasRule(unit, /\bHero\b/i) &&
      !/\b(walker|mech|titan|suit|dread)\b/i.test(n));
  const isWalker =
    /\b(walker|exo-suit|dreadnought|mech|titan|oni|suit|golem|giant|monster|dread)\b/i.test(n) ||
    (model.maxWounds >= 6 && unit.models.length <= 3 && !unitHasRule(unit, /\bHero\b/i) && !isTank);
  const isBiker = /\b(bikers?|bikes?|cavalry|riders?|speeders?|jetbikes?|steeds?|hounds?|buggy|buggies)\b/i.test(n);
  const isFlying = unitHasRule(unit, /\bFlying\b/i);
  const isHero = model.label === 'H' || (unit.models.length === 1 && unitHasRule(unit, /\bHero\b/i));

  // Faction-specific sprites: Blessed Sisters (Adeptas Sororitas)
  const isSister =
    /\b(sister|sisters|canoness|sororitas|celestian|seraphim|zephyrim|retributor|fanatic|novice|constance|organ tank|procession altar|blessed titan|infernal attack)\b/i.test(n) ||
    unitHasRule(unit, /\bDevout\b/i);
  if (isSister) {
    if (/\btitan\b/i.test(n)) return 'sister_titan';
    if (/\borgan\b/i.test(n)) return 'sister_organ_tank';
    if (/\baltar\b/i.test(n)) return 'sister_altar';
    if (/\binfernal\b/i.test(n)) return 'sister_infernal';
    if (/\bapc\b/i.test(n) || unit.transportCapacity !== null) return 'sister_apc';
    if (isTank || /\bbattle tank\b/i.test(n)) return 'sister_battle_tank';
    if (/\bexo-?suit\b/i.test(n)) return 'sister_exosuit';
    if (/\bsupport walker\b/i.test(n)) return 'sister_support_walker';
    if (/\bassault walker\b/i.test(n) || isWalker) return 'sister_assault_walker';
    if (isBiker) return /\bfanatic\b/i.test(n) ? 'sister_biker_fanatic' : 'sister_biker';
    if (/\bdestroyer\b/i.test(n)) return 'sister_destroyer';
    if (/\bprotector\b/i.test(n)) return 'sister_protector';
    if (/\bsniper\b/i.test(n)) return 'sister_sniper';
    if (/\bfanatic\b/i.test(n)) return 'sister_fanatic';
    if (/\bnovice\b/i.test(n)) return 'sister_novice';
    if (isFlying) return 'sister_assault';
    if (isHero || /\b(canoness|superior|high sister|constance)\b/i.test(n)) return 'sister_canoness';
    if (
      /\bsupport\b/i.test(n) ||
      unit.weapons.some((w) => /\b(flamer|heavy|melta)\b/i.test(w.name))
    ) {
      return 'sister_support';
    }
    return 'sister_warrior';
  }

  // Faction-specific sprites: Orc Marauders / Greenskins
  const isOrc =
    /\b(orc|ork|boy|boyz|loota|commando|kommandos|shoota|shootas|mob|warboss|nob|nobz|grot|goblin|battle rig|beast rig|looted tank|boss walker|gargantuan)\b/i.test(n) ||
    unitHasRule(unit, /\b(Ferocious|Bad Shot)\b/i);
  if (isOrc) {
    if (/\b(aircraft|fighter|bommer|bomber|jet|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'orc_aircraft';
    if (/\b(gargantuan|squiggoth|titan|great beast)\b/i.test(n)) return 'orc_titan_beast';
    if (/\b(battle rig|battlewagon|fortress|wagon)\b/i.test(n)) return 'orc_battle_rig';
    if (/\b(beast rig|kill rig|monster|dino)\b/i.test(n)) return 'orc_beast_rig';
    if (/\b(boss walker|mega walker|dread|stompa|gorkanaut|morkanaut)\b/i.test(n)) return 'orc_boss_walker';
    if (isWalker) return 'orc_walker';
    if (/\b(buggy|dragsta|scrapjet)\b/i.test(n)) return 'orc_buggy';
    if (/\btrike\b/i.test(n)) return 'orc_trike';
    if (/\b(truck|trukk)\b/i.test(n) || unit.transportCapacity !== null) return 'orc_truck';
    if (isTank || /\btank\b/i.test(n)) return 'orc_tank';
    if (/\b(hover[- ]?bikers?|jetbikes?|kopters?|deffkoptas?)\b/i.test(n)) return 'orc_hover_biker';
    if (/\b(beast riders?|boars?|squigs?|cavalry)\b/i.test(n)) return 'orc_beast_rider';
    if (isBiker) return 'orc_biker';
    if (/\b(ultra veterans?|ultra boss|mega|meganobs?)\b/i.test(n)) return 'orc_ultra';
    if (/\b(jump pack|stormboys?|stormboyz)\b/i.test(n) || isFlying) return 'orc_jump';
    if (/\b(infiltrators?|snipers?|commandos?|kommandos?)\b/i.test(n)) return 'orc_sniper';
    if (/\b(berserkers?|savages?)\b/i.test(n)) return 'orc_berserker';
    if (isHero || /\bboss\b/i.test(n)) return 'orc_boss';
    if (
      /\b(loota|flash|gunner)\b/i.test(n) ||
      unit.weapons.some((w) => /\b(heavy machinegun|deffgun|big shoota|rocket)\b/i.test(w.name))
    ) {
      return 'orc_loota';
    }
    return 'orc_boy';
  }

  // Faction-specific sprites: Human Defense Force (HDF / Imperial Guard)
  const isHdf =
    (!/\binfected\b/i.test(n) &&
      /\b(company leader|commissar|infantry squad|conscripts?|storm ?troopers?|sniper ?troopers?|kasrkin|weapon teams?|heavy weapons?|ogres?|ogryns?|bullgryns?|rough riders?|field artillery|field gun|guardsm[ae]n|hdf|light walker|sentinel|chimera|taurox|valkyrie|leman russ|baneblade|basilisk|hellhound|military ?apc|attack ?flame ?tank|main ?battle ?tank|artillery tank|super-?heavy tank|support vehicle|light gunship|heavy gunship)\b/i.test(n)) ||
    unitHasRule(unit, /\b(Hold the Line|Take Aim|Double Time|Get Back in the Fight)\b/i);
  if (isHdf) {
    if (/\b(super-?heavy|baneblade|shadowsword|titan)\b/i.test(n)) return 'hdf_superheavy_tank';
    if (
      /\b(light gunship|valkyrie|dropship)\b/i.test(n) ||
      (unitHasRule(unit, /\bAircraft\b/i) && unit.transportCapacity !== null)
    ) {
      return 'hdf_gunship';
    }
    if (/\b(heavy gunship|gunship|aircraft|fighter|bomber|thunderbolt|jet|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) {
      return 'hdf_fighter';
    }
    if (/\b(artillery tank|basilisk|manticore|wyvern|self-propelled)\b/i.test(n)) return 'hdf_artillery_tank';
    if (/\b(field artillery|field gun|howitzer|ordnance|mortar team|artillery)\b/i.test(n) || unitHasRule(unit, /\bArtillery\b/i)) {
      return 'hdf_artillery';
    }
    if (/\b(support vehicle|flamer? tank|hellhound|inferno)\b/i.test(n)) return 'hdf_flamer_tank';
    if (/\b(apc|chimera|taurox|truck)\b/i.test(n) || unit.transportCapacity !== null) return 'hdf_apc';
    if (isTank || /\b(battle tank|leman russ|tank)\b/i.test(n)) return 'hdf_battle_tank';
    if (isWalker || /\b(light walker|sentinel|walker)\b/i.test(n)) return 'hdf_walker';
    if (/\b(cavalry|rough riders?|lancers?|horse)\b/i.test(n) || isBiker) return 'hdf_cavalry';
    if (/\b(ogres?|ogryns?|bullgryns?|bodyguard)\b/i.test(n)) return 'hdf_ogre';
    if (/\b(weapon teams?|heavy weapons?|support squad)\b/i.test(n)) return 'hdf_weapon_team';
    if (/\b(snipers?|ratlings?|marksmen|recon)\b/i.test(n)) return 'hdf_sniper';
    if (/\b(storm ?troopers?|special weapons?|kasrkin|scion|veterans?|grenadiers?)\b/i.test(n)) return 'hdf_stormtrooper';
    if (isHero || /\b(company leader|commander|commissar|officer|lord)\b/i.test(n)) return 'hdf_commander';
    return 'hdf_infantry';
  }

  // Faction-specific sprites: Dark Brothers (Carcharodons / Space Sharks)
  const isDarkBrother =
    /\b(dark ?brothers?|dark ?master|dark ?assault|dark ?destroyers?|dark ?pathfinders?|dark ?support|dark ?bikers?|dark ?hover ?speeders?|dark ?attack ?walker|dark ?heavy ?walker|dark ?apc|dark ?battle ?tank|dark ?heavy.*tank|dark ?drop ?pod|dark ?attack ?fighter|dark ?gunship|carcharodons?|space ?sharks?|shark|tyberos)\b/i.test(n) ||
    unitHasRule(unit, /\b(Grim|Darkborn|Born in Darkness)\b/i);
  if (isDarkBrother) {
    if (/\b(drop ?pod|orbital ?pod)\b/i.test(n)) return 'dark_drop_pod';
    if (
      /\b(gunship|stormraven|dropship)\b/i.test(n) ||
      (unitHasRule(unit, /\bAircraft\b/i) && unit.transportCapacity !== null)
    ) {
      return 'dark_gunship';
    }
    if (/\b(attack ?fighter|fighter|stormtalon|aircraft|jet|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) {
      return 'dark_fighter';
    }
    if (/\b(heavy.*tank|assault.*tank|land ?raider|repulsor)\b/i.test(n)) return 'dark_heavy_tank';
    if (/\b(apc|rhino|impulsor|razorback)\b/i.test(n) || unit.transportCapacity !== null) return 'dark_apc';
    if (isTank || /\b(battle ?tank|predator|gladiator|tank)\b/i.test(n)) return 'dark_battle_tank';
    if (/\b(heavy.*walker|siege|leviathan|redemptor|brutalis|ballistus)\b/i.test(n)) return 'dark_heavy_walker';
    if (isWalker || /\b(walker|dreadnought|dread)\b/i.test(n)) return 'dark_walker';
    if (/\b(speeders?|hover ?speeders?|attack ?speeders?|land ?speeders?)\b/i.test(n)) return 'dark_speeder';
    if (isBiker) return 'dark_biker';
    if (isHero || /\b(master|captain|commander|chapter master|tyberos|lord|chaplain|librarian)\b/i.test(n)) {
      return 'dark_master';
    }
    if (/\b(destroyers?|terminators?|guard|veterans?|knights?)\b/i.test(n) || model.maxWounds >= 3) {
      return 'dark_destroyer';
    }
    if (/\b(assault|jump|vanguard|inceptor)\b/i.test(n) || isFlying) return 'dark_assault';
    if (/\b(pathfinders?|scouts?|snipers?|eliminators?|infiltrators?|recon)\b/i.test(n)) return 'dark_pathfinder';
    if (
      /\b(support|devastators?|hellblasters?|heavy|eradicators?)\b/i.test(n) ||
      unit.weapons.some((w) => /\b(plasma cannon|heavy|lascannon|missile|grav|melta)\b/i.test(w.name))
    ) {
      return 'dark_support';
    }
    return 'dark_brother';
  }

  // Faction-specific sprites: Daemons of War (Blood / War Daemons)
  const isDaemonWar =
    /\b(daemons?|war ?warriors?|war ?harbingers?|ascended|bloodletters?|blood ?riders?|juggernauts?|war ?hounds?|flesh ?hounds?|war ?furies|furies|war ?spawn|chaos ?spawn|bloodthirster|skull ?cannon|blood ?throne|soul ?grinder|khorne|hellhound|avatar of war|war ?titan|war ?drake|heldrake|cerberus|karanak|war ?serpent|war ?brute|blood ?tank|spider ?walker|daemon ?engine)\b/i.test(n) ||
    unitHasRule(unit, /\b(Warbound|Daemon)\b/i);
  if (isDaemonWar) {
    if (/\b(war ?titan|lord of skulls|titan|colossus|brass ?walker)\b/i.test(n)) return 'daemon_titan';
    if (/\b(avatar|bloodthirster|greater ?daemon|exalted)\b/i.test(n)) return 'daemon_avatar';
    if (/\b(drake|heldrake|dragon|aircraft|flyer)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'daemon_drake';
    if (/\b(cannon|tank|throne|chariot|artillery)\b/i.test(n) || isTank) return 'daemon_cannon';
    if (/\b(spider|grinder|mortar|engine|crawler|walker)\b/i.test(n) || isWalker) return 'daemon_spider_mortar';
    if (/\b(cerberus|karanak|three-?headed|alpha ?hound)\b/i.test(n)) return 'daemon_cerberus';
    if (/\b(serpent|snake|naga|fiend)\b/i.test(n)) return 'daemon_serpent';
    if (/\b(brute|golem|giant|hulk|crusher ?beast)\b/i.test(n)) return 'daemon_brute';
    if (/\b(ascended|daemon ?prince)\b/i.test(n)) return 'daemon_ascended';
    if (/\b(spawn|mutant)\b/i.test(n)) return 'daemon_spawn';
    if (/\b(hounds?|dogs?|beasts?)\b/i.test(n)) return 'daemon_hound';
    if (/\b(juggernauts?|blood ?riders?|crushers?|cavalry|riders?)\b/i.test(n) || isBiker) {
      return 'daemon_juggernaut';
    }
    if (/\b(furies|harpies|winged)\b/i.test(n) || isFlying) return 'daemon_fury';
    if (/\b(whip\w*|lash\w*|herald|champion|executioner|slayer)\b/i.test(n)) return 'daemon_whip';
    if (isHero || /\b(harbinger|lord|master|chosen)\b/i.test(n)) return 'daemon_harbinger';
    return 'daemon_warrior';
  }

  // Faction-specific sprites: Eternal Dynasty (Cyber-Samurai)
  const isDynasty =
    /\b(dynasty|eternal ?dynasty|royal ?guard|samurai|ninjas?|shinobi|oni|shogun|daimyo|tengu|winged ?guard|cyber-?samurai|dragon ?bike|attack ?jetbike|attack ?drones?|spider ?walker)\b/i.test(n) ||
    unitHasRule(unit, /\b(Clan Warrior|Dynasty)\b/i);
  if (isDynasty) {
    if (/\b(titan|colossus|shogun ?mech)\b/i.test(n)) return 'dynasty_titan';
    if (/\b(aircraft|fighter|bomber|gunship|jet|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'dynasty_fighter';
    if (/\b(drones?|swarm)\b/i.test(n)) return 'dynasty_drones';
    if (/\b(spider|artillery|quad|siege)\b/i.test(n) || unitHasRule(unit, /\bArtillery\b/i)) return 'dynasty_spider';
    if (/\b(apc|transport)\b/i.test(n) || unit.transportCapacity !== null) return 'dynasty_apc';
    if (isTank || /\b(tank|hover ?tank)\b/i.test(n)) return 'dynasty_tank';
    if (/\b(heavy ?oni|oni ?walker|heavy ?walker|heavy ?mech)\b/i.test(n) || (isWalker && model.maxWounds >= 9)) {
      return 'dynasty_oni_walker';
    }
    if (/\b(light ?mech|recon ?mech|mech|walker)\b/i.test(n) || isWalker) return 'dynasty_mech';
    if (/\b(oni|battlesuit|exo-?suit|heavy ?suit)\b/i.test(n)) return 'dynasty_oni';
    if (/\b(jetbikes?|riders?|bikes?|cavalry|hover ?bike)\b/i.test(n) || isBiker) return 'dynasty_jetbike';
    if (/\b(winged|tengu|jump|sky)\b/i.test(n) || isFlying) return 'dynasty_winged';
    if (/\b(ninjas?|shinobi|assassins?|shadow)\b/i.test(n)) return 'dynasty_ninja';
    if (/\b(snipers?|scouts?|marksmen|hunters?)\b/i.test(n)) return 'dynasty_sniper';
    if (/\b(royal ?guard|honour ?guard|honor ?guard|bodyguard|spear|halberd)\b/i.test(n)) return 'dynasty_royal_guard';
    if (isHero || /\b(leader|shogun|daimyo|commander|lord|champion)\b/i.test(n)) return 'dynasty_leader';
    return 'dynasty_warrior';
  }

  // Faction-specific sprites: Human Inquisition (Inquisitors, Enforcers, Assassins, Retinue & Vehicles)
  const isInquisition =
    /\b(inquisit\w*|enforcers?|arbites|crusaders?|acolytes?|henchm[ae]n|vindicare|callidus|eversor|culexus|death ?cult|sanctioned ?psyker|mystics?|daemonhost|witch ?hunter|daemon ?hunter|xenos ?hunter|breachers?|flagellants?|arco-?flagellants?|servitors?|preachers?|confessors?|chem-?tank)\b/i.test(n) ||
    unitHasRule(unit, /\bInquisitorial Agent\b/i);
  if (isInquisition) {
    if (/\b(chem-?tank|battle ?tank|combat ?vehicle|tank)\b/i.test(n) || (isTank && unit.transportCapacity === null)) return 'inq_chem_tank';
    if (/\b(apc|transport|immolator|chimera)\b/i.test(n) || unit.transportCapacity !== null) return 'inq_apc';
    if (isWalker || /\b(walker|sentinel|karamazov)\b/i.test(n)) return 'inq_walker';
    if (/\b(servitors?|brute|cyborg)\b/i.test(n)) return 'inq_servitor';
    if (/\b(flagellants?|penitents?|whips?)\b/i.test(n)) return 'inq_flagellant';
    if (/\b(preachers?|priests?|confessors?|missionar\w*)\b/i.test(n)) return 'inq_preacher';
    if (/\b(psykers?|psychic|mystics?|daemonhost|sanctioned|caster)\b/i.test(n) || unitHasRule(unit, /\bCaster(\s*\(|\s+Group)/i)) {
      return 'inq_psyker';
    }
    if (/\b(snipers?|vindicare|surveillance|marksmen)\b/i.test(n)) return 'inq_sniper';
    if (/\b(death ?cult|callidus|blade ?assassin)\b/i.test(n)) return 'inq_blade_assassin';
    if (/\b(assassins?|eversor|culexus)\b/i.test(n)) return 'inq_assassin';
    if (/\b(crusaders?|paladins?|templar|zealot)\b/i.test(n)) return 'inq_crusader';
    if (/\b(enforcers?|arbites|riot|subjugator)\b/i.test(n)) return 'inq_enforcer';
    if (/\b(acolytes?|henchm[ae]n|retinue|agents?)\b/i.test(n)) return 'inq_acolyte';
    if (isHero || /\b(inquisitor|lord|interrogator|master)\b/i.test(n)) return 'inq_lord';
    if (
      /\b(gunners?|veterans?|heavy|support)\b/i.test(n) ||
      unit.weapons.some((w) => /\b(heavy|plasma|melta|flamer|bolter)\b/i.test(w.name))
    ) {
      return 'inq_gunner';
    }
    return 'inq_trooper';
  }

  // Faction-specific sprites: Soul-Snatcher Cults (Underground Alien-Hybrid Mining Cult)
  const isSoulSnatcher =
    /\b(soul-?snatch\w*|neophytes?|cult ?leader|cult ?hitman|cult ?apc|cult ?battle ?tank|supreme ?leader|patriarch|magus|primus|kelermorph|sanctus|aberrants?|abominant|acolytes? ?hybrid|hybrid ?acolytes?|metamorphs?|jackals?|mining ?cult|mining ?walker|mining ?truck|mutant ?brute|brute ?champion|minions?|grinder|goliath|rockgrinder|ridgerunner)\b/i.test(n) ||
    unitHasRule(unit, /\b(Cult Ambush|Tunneling|Fanatic)\b/i);
  if (isSoulSnatcher) {
    if (/\b(grinder|mining ?truck|rockgrinder|goliath|drill)\b/i.test(n)) return 'cult_grinder';
    if (/\b(support ?vehicle|ridgerunner|survey|radar|mortar ?truck)\b/i.test(n)) return 'cult_support_truck';
    if (/\b(apc|transport)\b/i.test(n) || unit.transportCapacity !== null) return 'cult_apc';
    if (isTank || /\b(battle ?tank|tank)\b/i.test(n)) return 'cult_tank';
    if (isWalker || /\b(light ?walker|mining ?walker|walker|sentinel)\b/i.test(n)) return 'cult_walker';
    if (/\b(quadbikes?|quads?|wolfquads?|atv|trikes?)\b/i.test(n)) return 'cult_quadbike';
    if (/\b(weapon ?team|heavy ?weapon|laser ?team|mining ?laser)\b/i.test(n)) return 'cult_weapon_team';
    if (/\b(supreme ?leader|patriarch|broodlord|alpha)\b/i.test(n)) return 'cult_patriarch';
    if (/\b(brute ?champion|abominant|overseer)\b/i.test(n)) return 'cult_champion';
    if (/\b(hitman|kelermorph|sanctus|assassin|gunslinger|sniper)\b/i.test(n)) return 'cult_hitman';
    if (/\b(cult ?leader|magus|primus|preacher|psyker|iconward)\b/i.test(n) || isHero) return 'cult_leader';
    if (isBiker || /\b(jackals?|dirt-?bike|bikers?)\b/i.test(n)) return 'cult_biker';
    if (/\b(soul-?snatchers?|snatchers?|purestrain|genestealers?)\b/i.test(n)) return 'cult_snatcher';
    if (/\b(mutant|aberrants?|brute|pick)\b/i.test(n) || model.maxWounds >= 3) return 'cult_mutant';
    if (/\b(acolyte|hybrid|metamorph|claw)\b/i.test(n)) return 'cult_acolyte';
    return 'cult_neophyte';
  }

  // Faction-specific sprites: Infected Colonies (Parasitic Bio-Horror Mutants)
  const isInfected =
    /\b(infected|zombies?|runners?|bug-?hounds?|bug-?swarms?|ravens?|hybrid ?elites?|hybrid ?warriors?|superior ?infected|colon\w* ?infected|plague ?colonists?|harvester ?walker|recon ?buggy|destroyer ?tank)\b/i.test(n) ||
    unitHasRule(unit, /\b(Undead|Infection|Infected)\b/i);
  if (isInfected) {
    if (/\b(gunship|skimmer|harvester|aircraft|flyer|dropship)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'inf_gunship';
    if (/\b(great ?combat ?beast|great ?beast|monstrosity|titan|behemoth)\b/i.test(n) || (model.maxWounds >= 12 && !isTank)) return 'inf_great_beast';
    if (/\b(buggy|recon ?buggy|truck|apc|jeep)\b/i.test(n)) return 'inf_buggy';
    if (isTank || /\b(destroyer ?tank|tank)\b/i.test(n)) return 'inf_tank';
    if (isWalker || /\b(sentinel|walker|mech)\b/i.test(n)) return 'inf_walker';
    if (/\b(swarms?|ravens?|grubs?|bugs?|bats?)\b/i.test(n)) return 'inf_swarm';
    if (/\b(superior|abomination|tentacle|overlord)\b/i.test(n) || (isHero && /\bbrute\b/i.test(n))) return 'inf_superior';
    if (/\b(brute|ogre|hulk)\b/i.test(n) || model.maxWounds >= 3) return 'inf_brute';
    if (/\b(hybrid.*leader|elite.*leader|commander|alpha)\b/i.test(n) || isHero) return 'inf_hybrid_leader';
    if (/\b(gunners?|heavy ?weapon|weapon ?team|support)\b/i.test(n)) return 'inf_gunner';
    if (/\b(bug-?hounds?|hounds?|dogs?)\b/i.test(n)) return 'inf_hound';
    if (/\b(hybrid.*elite|elites?|commando|sniper)\b/i.test(n)) return 'inf_hybrid_elite';
    if (/\b(hybrid|claw)\b/i.test(n)) return 'inf_hybrid';
    if (/\b(soldiers?|troopers?|hazmat|guards?)\b/i.test(n)) return 'inf_soldier';
    if (/\b(runners?|feral|fast)\b/i.test(n)) return 'inf_runner';
    return 'inf_zombie';
  }

  // Faction-specific sprites: Rebel Guerrillas (Multi-Species Alien Freedom Fighters)
  const isRebel =
    /\b(rebel|guerrilla|squamatian|simian|ursid|locust|iguanoid|kentaur\w*|rhinoker\w*|rebel ?leader|rebel ?dropship|transport ?hovercraft|anti-?grav ?battle ?tank)\b/i.test(n);
  if (isRebel) {
    if (/\b(dropship|gunship|aircraft|flyer|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'rebel_dropship';
    if (/\b(hovercraft|apc|transport)\b/i.test(n) || unit.transportCapacity !== null) return 'rebel_hovercraft';
    if (/\b(rhinoker\w*|rhino|juggernaut|brute)\b/i.test(n) || isWalker) return 'rebel_rhino';
    if (isTank || /\b(battle ?tank|anti-?grav.*tank|tank)\b/i.test(n)) return 'rebel_tank';
    if (/\b(kentaur\w*|centaur|cavalry)\b/i.test(n)) return 'rebel_kentaur';
    if (/\b(attack ?bike|trike|scythe)\b/i.test(n)) return 'rebel_attack_bike';
    if (/\b(jetbik\w*|hover ?bike|speeder)\b/i.test(n)) return 'rebel_jetbiker';
    if (isBiker || /\b(simian.*biker|bikers?)\b/i.test(n)) return 'rebel_simian_biker';
    if (/\b(simian.*champ\w*|simian.*hero|gorilla.*champ)\b/i.test(n) || (isHero && /\bsimian\b/i.test(n))) return 'rebel_simian_champ';
    if (/\b(simian|ape|gorilla)\b/i.test(n)) return 'rebel_simian_shock';
    if (/\b(squamatian.*guard|royal ?guard|bodyguard)\b/i.test(n)) return 'rebel_squamatian_guard';
    if (/\b(squamatian|lizard|reptil\w*)\b/i.test(n)) return 'rebel_squamatian';
    if (/\b(iguanoid|chameleon|sniper|marksman)\b/i.test(n)) return 'rebel_iguanoid';
    if (/\b(locust|striker|insect\w*|winged)\b/i.test(n) || isFlying) return 'rebel_locust';
    if (isHero || /\b(leader|commander|veteran|hero)\b/i.test(n)) return 'rebel_leader';
    return 'rebel_ursid';
  }

  // Faction-specific sprites: Gangs of Eden / Hive City Gangs
  const isGang =
    /\b(gangs?|gangers?|eden|hive ?city|juves?|outlaws?|scavengers?|punks?|outriders?|scum|underhive|goliath ?gang|escher|orlock|van ?saar|cawdor|delaque|nomads?|raiders?|bruisers?)\b/i.test(n);
  if (isGang) {
    if (/\b(dropship|gunship|aircraft|flyer|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) return 'gang_dropship';
    if (/\b(hovercraft|hover-?bus|bus|apc|transport|truck)\b/i.test(n) || unit.transportCapacity !== null) return 'gang_hovercraft';
    if (isTank || /\b(battle ?tank|tank)\b/i.test(n)) return 'gang_tank';
    if (/\b(attack ?bike|trike|buggy|scythe)\b/i.test(n)) return 'gang_attack_bike';
    if (/\b(jetbik\w*|hover ?bike|speeder)\b/i.test(n)) return 'gang_jetbiker';
    if (/\b(outriders?|lancers?|monowheel|cavalry)\b/i.test(n)) return 'gang_outrider';
    if (isBiker || /\b(bikers?|bikes?)\b/i.test(n)) return 'gang_biker';
    if (/\b(loader|power-?loader|walker|exo-?suit|mech|clamp)\b/i.test(n) || isWalker) return 'gang_loader';
    if (/\b(brutes?|bruisers?|ogres?|enforcers?|heavy ?champ\w*|juggernaut)\b/i.test(n) || model.maxWounds >= 3) return 'gang_brute';
    if (/\b(duelists?|assassins?|blades?|guard|bodyguard|melee)\b/i.test(n)) return 'gang_duelist';
    if (/\b(snipers?|scouts?|marksmen|hunters?)\b/i.test(n)) return 'gang_sniper';
    if (/\b(shields?|breachers?|riot|strikers?)\b/i.test(n)) return 'gang_shield';
    if (/\b(techs?|mechanics?|welders?|shock|specialists?|gunners?|heavy)\b/i.test(n)) return 'gang_tech';
    if (/\b(veterans?|boss|champions?|lieutenants?)\b/i.test(n)) return 'gang_veteran';
    if (isHero || /\b(leaders?|commanders?|captains?|hero)\b/i.test(n)) return 'gang_leader';
    return 'gang_trooper';
  }

  // Faction-specific sprites: Battle / Prime / Havoc Brothers (Generic Space Marines)
  const isBattleBrother =
    /\b(battle ?brothers?|prime ?brothers?|havoc ?brothers?|blood ?brothers?|wolf ?brothers?|knight ?brothers?|watch ?brothers?|master ?brothers?|brothers?|space ?marines?|marines?|intercessors?|tactical|devastators?|terminators?|destroyers?|pathfinders?|assault ?brothers?|support ?brothers?|hover ?speeders?|attack ?speeders?|land ?speeders?|drop ?pod|land ?raider|predator|rhino|dreadnought|attack ?walker|heavy ?walker)\b/i.test(n) ||
    unitHasRule(unit, /\b(Veteran Infantry|Battleborn|Prime|Havoc)\b/i);
  if (isBattleBrother) {
    if (/\b(drop ?pod|orbital ?pod)\b/i.test(n)) return 'bro_drop_pod';
    if (
      /\b(gunship|stormraven|dropship)\b/i.test(n) ||
      (unitHasRule(unit, /\bAircraft\b/i) && unit.transportCapacity !== null)
    ) {
      return 'bro_gunship';
    }
    if (/\b(attack ?fighter|fighter|stormtalon|aircraft|jet|plane)\b/i.test(n) || unitHasRule(unit, /\bAircraft\b/i)) {
      return 'bro_fighter';
    }
    if (/\b(heavy.*tank|assault.*tank|land ?raider|repulsor)\b/i.test(n)) return 'bro_heavy_tank';
    if (/\b(apc|rhino|impulsor|razorback)\b/i.test(n) || unit.transportCapacity !== null) return 'bro_apc';
    if (isTank || /\b(battle ?tank|predator|gladiator|tank)\b/i.test(n)) return 'bro_battle_tank';
    if (/\b(heavy.*walker|siege|leviathan|redemptor|brutalis|ballistus)\b/i.test(n)) return 'bro_heavy_walker';
    if (isWalker || /\b(walker|dreadnought|dread)\b/i.test(n)) return 'bro_walker';
    if (/\b(speeders?|hover ?speeders?|attack ?speeders?|land ?speeders?)\b/i.test(n)) return 'bro_speeder';
    if (isBiker) return 'bro_biker';
    if (isHero || /\b(master|captain|commander|chapter master|lord|chaplain|librarian|champion)\b/i.test(n)) {
      return 'bro_master';
    }
    if (/\b(destroyers?|terminators?|guard|veterans?|knights?|chosen)\b/i.test(n) || model.maxWounds >= 3) {
      return 'bro_destroyer';
    }
    if (/\b(assault|jump|vanguard|inceptor|raptor)\b/i.test(n) || isFlying) return 'bro_assault';
    if (/\b(pathfinders?|scouts?|snipers?|eliminators?|infiltrators?|recon)\b/i.test(n)) return 'bro_pathfinder';
    if (
      /\b(support|devastators?|hellblasters?|heavy|eradicators?|havoc)\b/i.test(n) ||
      unit.weapons.some((w) => /\b(plasma cannon|heavy|lascannon|missile|grav|melta)\b/i.test(w.name))
    ) {
      return 'bro_support';
    }
    return 'bro_brother';
  }

  // Faction-specific sprites: Alien Hives (Biomechanical Insectoid Space Monsters)
  const isAlienHive =
    /\b(hive ?lord|prime ?warrior|snatcher ?lord|assault ?grunts?|shooter ?grunts?|grunts?|spores?|hive ?swarms?|hive ?warriors?|hive ?guardians?|tyranids?|termagants?|hormagaunts?|carnivo-?rex|toxico-?rex|burrower|hive ?titan|synapse ?beasts?|venom ?beasts?|shadow ?leapers?|mortar ?beast|flamer ?beast|rapacious ?beast|swarm-?bringer|carrier ?spore|alien ?hive)\b/i.test(n) ||
    unitHasRule(unit, /\b(Hive Mind|Hive Bond|No Retreat)\b/i);
  if (isAlienHive) {
    if (/\b(hive ?titan|bio-?titan|hierophant|titan)\b/i.test(n)) return 'hive_titan';
    if (/\b(rapacious|swarm-?bringer|dragon|harpy|crone|aircraft|flyer)\b/i.test(n) || unitHasRule(unit, /\b(Aircraft|Flying)\b/i)) return 'hive_rapacious';
    if (/\b(burrower|trygon|mawloc|worm|serpent)\b/i.test(n)) return 'hive_burrower';
    if (/\b(carnivo-?rex|toxico-?rex|carnifex|rex|juggernaut)\b/i.test(n)) return 'hive_carnivorex';
    if (/\b(mortar ?beast|flamer ?beast|biovore|exocrine|pyrovore|artillery)\b/i.test(n)) return 'hive_mortar_beast';
    if (/\b(carrier ?spore|invasion ?carrier|tyrannocyte|drop ?pod)\b/i.test(n) || unit.transportCapacity !== null) return 'hive_carrier';
    if (/\b(synapse|venom ?beast|zoanthrope|venomthrope|psychic|brain)\b/i.test(n)) return 'hive_synapse';
    if (/\b(shadow ?leaper|leaper|hunter|lictor|mantis)\b/i.test(n)) return 'hive_leaper';
    if (/\b(hive ?lord|tyrant|swarmlord)\b/i.test(n)) return 'hive_lord';
    if (/\b(snatcher ?lord|broodlord|stalker)\b/i.test(n)) return 'hive_snatcher_lord';
    if (/\b(prime|alpha)\b/i.test(n) || isHero) return 'hive_prime';
    if (/\b(spores?|spore ?mine)\b/i.test(n)) return 'hive_spores';
    if (/\b(swarms?|rippers?|grubs?)\b/i.test(n)) return 'hive_swarm';
    if (/\b(warriors?|guardians?|guard)\b/i.test(n) || model.maxWounds >= 3) return 'hive_warrior';
    if (/\b(assault|hormagaunt|melee|scythe)\b/i.test(n) || !unit.weapons.some((w) => w.range > 0)) {
      return 'hive_assault_grunt';
    }
    return 'hive_shooter_grunt';
  }

  // Generic grimdark sci-fi archetypes for any other ArmyForge faction
  if (isTank) return 'tank';
  if (isWalker) return 'walker';
  if (isBiker) return 'biker';
  if (isFlying) return 'flying';
  if (isHero) return 'hero';
  if (model.maxWounds >= 3) return 'heavy_infantry';
  const hasRanged = unit.weapons.some((w) => w.range > 12 || (w.range > 0 && w.attacks >= 2));
  const hasOnlyShortOrMelee =
    !hasRanged &&
    unit.weapons.some((w) => w.range === 0 && (w.attacks >= 2 || /sword|axe|claw|blade|chainsword/i.test(w.name)));
  return hasOnlyShortOrMelee ? 'infantry_melee' : 'infantry_ranged';
}

/**
 * Draws a subtle directional facing chevron on the rim of a 2.5D model base.
 */
export function drawFacingChevron25d(
  ctx: CanvasRenderingContext2D,
  unit: TabletopUnit,
  model: ModelToken,
  cx: number,
  topY: number,
  rx: number,
  ry: number,
): void {
  const facing = model.facing ?? getDefaultFacing(unit);
  const fx = Math.cos(facing);
  const fy = Math.sin(facing);
  const tipX = cx + fx * (rx + Math.max(4, rx * 0.28));
  const tipY = topY + fy * (ry + Math.max(3, ry * 0.28));
  const spread = 0.34;
  const b1x = cx + Math.cos(facing - spread) * (rx * 0.94);
  const b1y = topY + Math.sin(facing - spread) * (ry * 0.94);
  const b2x = cx + Math.cos(facing + spread) * (rx * 0.94);
  const b2y = topY + Math.sin(facing + spread) * (ry * 0.94);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(tipX, tipY);
  ctx.lineTo(b1x, b1y);
  ctx.lineTo(b2x, b2y);
  ctx.closePath();
  ctx.fillStyle = unit.side === 'player' ? '#7dd3fc' : '#fca5a5';
  ctx.fill();
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

/**
 * Renders the painted 2.5D acrylic standee miniature standing on top of its faction base,
 * flipping horizontally according to `model.facing` and hovering when `Flying`.
 */
export function drawStandeeMiniature25d(
  ctx: CanvasRenderingContext2D,
  unit: TabletopUnit,
  model: ModelToken,
  cx: number,
  topY: number,
  rx: number,
  ry: number,
  onLoad?: () => void,
): boolean {
  const key = classifyMiniatureSpriteKey(unit, model);
  const img = getAtlasImage(key, onLoad);
  if (!img) return false;

  const facing = model.facing ?? getDefaultFacing(unit);
  const flipLeft = Math.cos(facing) < -0.15;
  const isFlying =
    key === 'flying' ||
    key === 'sister_assault' ||
    key === 'orc_jump' ||
    key === 'orc_hover_biker' ||
    key === 'orc_aircraft' ||
    key === 'hdf_gunship' ||
    key === 'hdf_fighter' ||
    key === 'dark_assault' ||
    key === 'dark_speeder' ||
    key === 'dark_fighter' ||
    key === 'dark_gunship' ||
    key === 'daemon_ascended' ||
    key === 'daemon_fury' ||
    key === 'daemon_drake' ||
    key === 'daemon_avatar' ||
    key === 'dynasty_jetbike' ||
    key === 'dynasty_winged' ||
    key === 'dynasty_drones' ||
    key === 'dynasty_fighter' ||
    key === 'inq_psyker' ||
    key === 'inf_gunship' ||
    key === 'inf_swarm' ||
    key === 'rebel_locust' ||
    key === 'rebel_jetbiker' ||
    key === 'rebel_dropship' ||
    key === 'gang_jetbiker' ||
    key === 'gang_dropship' ||
    key === 'bro_assault' ||
    key === 'bro_speeder' ||
    key === 'bro_fighter' ||
    key === 'bro_gunship' ||
    key === 'hive_lord' ||
    key === 'hive_spores' ||
    key === 'hive_synapse' ||
    key === 'hive_rapacious';
  const isVehicle =
    key === 'tank' ||
    key === 'biker' ||
    key === 'sister_biker' ||
    key === 'sister_biker_fanatic' ||
    key === 'sister_apc' ||
    key === 'sister_altar' ||
    key === 'sister_infernal' ||
    key === 'sister_organ_tank' ||
    key === 'sister_battle_tank' ||
    key === 'orc_biker' ||
    key === 'orc_hover_biker' ||
    key === 'orc_beast_rider' ||
    key === 'orc_trike' ||
    key === 'orc_truck' ||
    key === 'orc_buggy' ||
    key === 'orc_tank' ||
    key === 'orc_battle_rig' ||
    key === 'orc_aircraft' ||
    key === 'hdf_cavalry' ||
    key === 'hdf_artillery' ||
    key === 'hdf_flamer_tank' ||
    key === 'hdf_battle_tank' ||
    key === 'hdf_artillery_tank' ||
    key === 'hdf_superheavy_tank' ||
    key === 'hdf_gunship' ||
    key === 'hdf_fighter' ||
    key === 'hdf_apc' ||
    key === 'dark_biker' ||
    key === 'dark_speeder' ||
    key === 'dark_apc' ||
    key === 'dark_battle_tank' ||
    key === 'dark_heavy_tank' ||
    key === 'dark_drop_pod' ||
    key === 'dark_fighter' ||
    key === 'dark_gunship' ||
    key === 'daemon_juggernaut' ||
    key === 'daemon_cannon' ||
    key === 'dynasty_jetbike' ||
    key === 'dynasty_apc' ||
    key === 'dynasty_tank' ||
    key === 'dynasty_fighter' ||
    key === 'inq_apc' ||
    key === 'inq_chem_tank' ||
    key === 'cult_biker' ||
    key === 'cult_quadbike' ||
    key === 'cult_apc' ||
    key === 'cult_support_truck' ||
    key === 'cult_grinder' ||
    key === 'cult_tank' ||
    key === 'inf_buggy' ||
    key === 'inf_tank' ||
    key === 'inf_gunship' ||
    key === 'rebel_kentaur' ||
    key === 'rebel_simian_biker' ||
    key === 'rebel_jetbiker' ||
    key === 'rebel_attack_bike' ||
    key === 'rebel_hovercraft' ||
    key === 'rebel_tank' ||
    key === 'rebel_dropship' ||
    key === 'gang_outrider' ||
    key === 'gang_biker' ||
    key === 'gang_jetbiker' ||
    key === 'gang_attack_bike' ||
    key === 'gang_hovercraft' ||
    key === 'gang_tank' ||
    key === 'gang_dropship' ||
    key === 'bro_biker' ||
    key === 'bro_speeder' ||
    key === 'bro_apc' ||
    key === 'bro_battle_tank' ||
    key === 'bro_heavy_tank' ||
    key === 'bro_drop_pod' ||
    key === 'bro_fighter' ||
    key === 'bro_gunship' ||
    key === 'hive_lord' ||
    key === 'hive_spores' ||
    key === 'hive_synapse' ||
    key === 'hive_rapacious';
  const isBig =
    key === 'walker' ||
    key === 'orc_walker' ||
    key === 'orc_boss_walker' ||
    key === 'orc_trike' ||
    key === 'orc_truck' ||
    key === 'orc_buggy' ||
    key === 'orc_beast_rig' ||
    key === 'orc_tank' ||
    key === 'orc_battle_rig' ||
    key === 'orc_aircraft' ||
    key === 'orc_ultra' ||
    key === 'hdf_ogre' ||
    key === 'hdf_artillery' ||
    key === 'hdf_weapon_team' ||
    key === 'hdf_flamer_tank' ||
    key === 'hdf_battle_tank' ||
    key === 'hdf_artillery_tank' ||
    key === 'hdf_gunship' ||
    key === 'hdf_fighter' ||
    key === 'hdf_apc' ||
    key === 'hdf_walker' ||
    key === 'dark_destroyer' ||
    key === 'dark_speeder' ||
    key === 'dark_walker' ||
    key === 'dark_heavy_walker' ||
    key === 'dark_apc' ||
    key === 'dark_battle_tank' ||
    key === 'dark_heavy_tank' ||
    key === 'dark_drop_pod' ||
    key === 'dark_fighter' ||
    key === 'dark_gunship' ||
    key === 'daemon_ascended' ||
    key === 'daemon_juggernaut' ||
    key === 'daemon_spawn' ||
    key === 'daemon_spider_mortar' ||
    key === 'daemon_cannon' ||
    key === 'daemon_drake' ||
    key === 'daemon_serpent' ||
    key === 'daemon_cerberus' ||
    key === 'daemon_brute' ||
    key === 'dynasty_oni' ||
    key === 'dynasty_oni_walker' ||
    key === 'dynasty_apc' ||
    key === 'dynasty_tank' ||
    key === 'dynasty_spider' ||
    key === 'dynasty_fighter' ||
    key === 'dynasty_mech' ||
    key === 'inq_servitor' ||
    key === 'inq_walker' ||
    key === 'inq_apc' ||
    key === 'inq_chem_tank' ||
    key === 'cult_patriarch' ||
    key === 'cult_champion' ||
    key === 'cult_mutant' ||
    key === 'cult_weapon_team' ||
    key === 'cult_quadbike' ||
    key === 'cult_walker' ||
    key === 'cult_apc' ||
    key === 'cult_support_truck' ||
    key === 'cult_grinder' ||
    key === 'cult_tank' ||
    key === 'inf_superior' ||
    key === 'inf_hybrid_leader' ||
    key === 'inf_brute' ||
    key === 'inf_walker' ||
    key === 'inf_buggy' ||
    key === 'inf_tank' ||
    key === 'inf_gunship' ||
    key === 'rebel_simian_champ' ||
    key === 'rebel_simian_shock' ||
    key === 'rebel_kentaur' ||
    key === 'rebel_rhino' ||
    key === 'rebel_attack_bike' ||
    key === 'rebel_hovercraft' ||
    key === 'rebel_tank' ||
    key === 'rebel_dropship' ||
    key === 'gang_brute' ||
    key === 'gang_outrider' ||
    key === 'gang_loader' ||
    key === 'gang_attack_bike' ||
    key === 'gang_hovercraft' ||
    key === 'gang_tank' ||
    key === 'gang_dropship' ||
    key === 'bro_destroyer' ||
    key === 'bro_speeder' ||
    key === 'bro_walker' ||
    key === 'bro_heavy_walker' ||
    key === 'bro_apc' ||
    key === 'bro_battle_tank' ||
    key === 'bro_heavy_tank' ||
    key === 'bro_drop_pod' ||
    key === 'bro_fighter' ||
    key === 'bro_gunship' ||
    key === 'hive_lord' ||
    key === 'hive_prime' ||
    key === 'hive_snatcher_lord' ||
    key === 'hive_warrior' ||
    key === 'hive_synapse' ||
    key === 'hive_leaper' ||
    key === 'hive_carrier' ||
    key === 'hive_mortar_beast' ||
    key === 'hive_carnivorex' ||
    key === 'hive_burrower' ||
    key === 'hive_rapacious' ||
    key === 'tank' ||
    key === 'sister_exosuit' ||
    key === 'sister_assault_walker' ||
    key === 'sister_support_walker' ||
    key === 'sister_apc' ||
    key === 'sister_altar' ||
    key === 'sister_infernal' ||
    key === 'sister_organ_tank' ||
    key === 'sister_battle_tank';
  const isTitan =
    key === 'sister_titan' ||
    key === 'orc_titan_beast' ||
    key === 'hdf_superheavy_tank' ||
    key === 'daemon_titan' ||
    key === 'daemon_avatar' ||
    key === 'dynasty_titan' ||
    key === 'inf_great_beast' ||
    key === 'hive_titan';

  // Scale standee height cleanly relative to base radius
  const heightMult = isTitan
    ? 3.05
    : isBig
      ? 2.55
      : key === 'hero' || key === 'sister_canoness' || key === 'orc_boss' || key === 'hdf_commander' || key === 'dark_master' || key === 'daemon_harbinger' || key === 'dynasty_leader' || key === 'inq_lord' || key === 'cult_leader' || key === 'inf_hybrid_leader' || key === 'rebel_leader' || key === 'rebel_squamatian' || key === 'gang_leader' || key === 'gang_veteran' || key === 'bro_master'
        ? 2.75
        : isVehicle
          ? 2.25
          : 2.45;
  const drawH = Math.max(22, rx * heightMult);
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  const drawW = drawH * aspect;

  // Hover lift for Flying units with shadow on base
  const liftY = isFlying ? rx * 0.55 : 0;
  const footY = topY + ry * 0.3 - liftY;

  ctx.save();
  if (isFlying) {
    ctx.beginPath();
    ctx.ellipse(cx, topY, rx * 0.52, ry * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.fill();
  }

  if (unit.activity === 'activated') {
    ctx.globalAlpha = 0.72;
  }

  ctx.translate(cx, footY);
  if (flipLeft) {
    ctx.scale(-1, 1);
  }
  ctx.drawImage(img, -drawW / 2, -drawH, drawW, drawH);
  ctx.restore();
  return true;
}
