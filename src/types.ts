export type GameScale = 'skirmish' | 'full';

export type FactionSide = 'player' | 'ai';

export type TerrainKind = 'blocking' | 'cover' | 'difficult' | 'dangerous';

export type TerrainShape = 'rect' | 'circle';

export type TerrainTrait =
  | 'impassable'
  | 'sight_blocking'
  | 'cover'
  | 'cover_inside'
  | 'difficult'
  | 'dense'
  | 'dangerous'
  | 'unstable';

export type TerrainTheme =
  | 'balanced'
  | 'verdun'
  | 'space_hulk'
  | 'jungle'
  | 'military_base'
  | 'city';

export type TerrainDensity = 'standard' | 'dense';

export type DeploymentLayout = 'top_bottom' | 'left_right' | 'diagonal' | 'corners';

export type AppPhase = 'setup' | 'terrain' | 'deploy' | 'play';
export type ViewMode = '2d' | '2.5d';

export type RollMode = 'auto' | 'manual';

export type DragMode = 'unit' | 'model';

export type UnitActionType = 'hold' | 'advance' | 'rush' | 'charge';

export type TacticalRole = 'objective' | 'fire_support' | 'heavy' | 'flanker';

export type MoraleState = 'normal' | 'shaken' | 'routed';

export type ActivityState = 'ready' | 'active' | 'activated' | 'destroyed';

export type LosStatus = 'clear' | 'cover' | 'blocked';

export interface Vec2 {
  x: number;
  y: number;
}

export interface TerrainPiece {
  id: string;
  name: string;
  /** Visual primary category for styling & backwards compatibility */
  kind: TerrainKind;
  shape: TerrainShape;
  traits: TerrainTrait[];
  /** Center X in inches */
  x: number;
  /** Center Y in inches */
  y: number;
  /** Width (or diameter X for circle) in inches */
  w: number;
  /** Height (or diameter Y for circle) in inches */
  h: number;
  /** Rotation in degrees */
  angle: number;
}

export interface ObjectiveMarker {
  id: number;
  x: number;
  y: number;
  owner: 'neutral' | 'player' | 'ai';
}

export interface ParsedWeapon {
  id: string;
  name: string;
  count: number;
  range: number; // 0 = melee
  attacks: number;
  ap: number;
  blast: number;
  deadly: number;
  rules: string[];
  raw: string;
}

export interface ModelToken {
  id: string;
  label: string;
  /** Center X in inches */
  x: number;
  /** Center Y in inches */
  y: number;
  /** Position at start of current activation (for movement range tracking) */
  startX: number;
  startY: number;
  /** Base radius in inches (e.g. 0.63" = 32mm diameter) */
  radius: number;
  maxWounds: number;
  wounds: number;
  alive: boolean;
  facing?: number; // radians: direction the miniature faces
}

export interface TabletopUnit {
  id: string;
  name: string;
  side: FactionSide;
  role: TacticalRole;
  quality: number; // e.g. 4 means 4+
  defense: number; // e.g. 4 means 4+
  tough: number; // wounds per model (1 default)
  transportCapacity: number | null;
  embarkedInId: string | null;
  disembarkLimit?: number;
  points: number;
  rules: string[];
  rawRules: string;
  weapons: ParsedWeapon[];
  models: ModelToken[];
  activity: ActivityState;
  morale: MoraleState;
  fatigued: boolean;
  /** Selected action during current activation */
  currentAction: UnitActionType | null;
  hasMoved: boolean;
  hasAttacked: boolean;
  usedWeaponIds: string[];
  usedLimitedWeaponIds: string[];
  attackKindUsed: 'ranged' | 'melee' | null;
  dangerousTestedThisActivation?: boolean;
  pendingMelee?: { targetId: string; woundsDealt: number };
  consolidatePending?: boolean;
}

export interface LosRay {
  from: Vec2;
  to: Vec2;
  status: LosStatus;
  shooterModelId: string;
  targetModelId: string;
  distance: number;
}

export interface UnitLosResult {
  status: LosStatus;
  minDistance: number;
  shootersWithLos: number;
  totalAliveShooters: number;
  coverApplies: boolean;
  rays: LosRay[];
}

export interface AttackPlan {
  attackerId: string;
  targetId: string;
  weaponId: string;
  weaponName: string;
  isMelee: boolean;
  totalAttacks: number;
  eligibleShooters: number;
  hitTarget: number; // e.g. 4 means 4+
  defenseTarget: number; // e.g. 5 means 5+
  ap: number;
  coverBonus: boolean;
  blast: number;
  deadly: number;
  rending: boolean;
  fracture?: boolean;
  poison: boolean;
  shred: boolean;
  rerollDefense4to6?: boolean;
  rerollDefense6?: boolean;
  extraHitOnSix: boolean; // Furious / Relentless / Surge
  extraAttackRollOn?: number; // Clan Warrior / Predator (6) or Enhanced (5)
  impact: number;
  heavyImpact?: boolean;
  reliable: boolean;
  unstoppable: boolean;
  limited: boolean;
  targetRegeneration: boolean;
  targetProtected?: boolean;
  targetParry?: number;
  notes: string[];
}

export interface CombatLogEntry {
  id: string;
  round: number;
  side: FactionSide | 'system';
  summary: string;
  details?: string;
}

export interface TabletopState {
  phase: AppPhase;
  scale: GameScale;
  terrainTheme: TerrainTheme;
  terrainDensity?: TerrainDensity;
  deploymentLayout: DeploymentLayout;
  tableWidth: number; // inches: 48 or 72
  tableHeight: number; // inches: 48
  round: number;
  maxRounds: number;
  turnSide: FactionSide;
  firstFinishedSide: FactionSide | null;
  playerVp: number;
  aiVp: number;
  gameOver?: boolean;
  gameOverVerdict?: string;
  rollMode: RollMode;
  dragMode: DragMode;
  playerRosterRaw: string;
  aiRosterRaw: string;
  terrains: TerrainPiece[];
  objectives: ObjectiveMarker[];
  units: TabletopUnit[];
  selectedUnitId: string | null;
  selectedModelId: string | null;
  targetUnitId: string | null;
  selectedWeaponId: string | null;
  selectedTerrainId: string | null;
  showRanges: boolean;
  showLos: boolean;
  measureMode: boolean;
  viewMode?: ViewMode;
  log: CombatLogEntry[];
}
