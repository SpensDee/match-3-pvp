/**
 * ╔══════════════════════════════════════════════════════════╗
 *   GEM BATTLE — GAME CONFIG
 *   Редактируй этот файл для балансировки игры
 * ╚══════════════════════════════════════════════════════════╝
 */
window.GAME_CONFIG = {

  /* ── BOARD ─────────────────────────────────────── */
  BOARD_SIZE: 6,

  /* ── TIMING (ms) ───────────────────────────────── */
  AI_DELAY_MS:      1000,
  GEM_POP_MS:        420,
  GEM_FALL_MS:       400,
  STAGGER_MS:        460,
  CASCADE_PAUSE_MS:  600,
  FLOAT_TEXT_MS:    2800,
  SHOP_EVERY:         10,
  UNDYING_DEATH_MS: 3000,
  REVIVE_ANIM_MS:   2000,

  /* ── PER-GEM EFFECT VALUES ─────────────────────── */
  EFFECTS: {
    armorPerGem:      5,   
    manaPerGem:      13,
    healPerGem:       9,
    healScale:       0.5,
    armorDecayPerTurn: 2,
  },

  /* ── BASE STATS ─────────────────────────────────── */
  BASE_STATS: {
    maxHp:       200,
    maxMana:     100,
    damage:       12,
    critChance:    0,
    critPower:   1.5,
    dodgeChance:   0,
    blockChance:   0,
    blockPower:  0.30,
    regen:         0,
    baseArmor:     0,
  },

  /* ── CLASSES ────────────────────────────────────── */
  CLASSES: {

    vampire: {
      name: 'Вампир', portrait: 'assets/classes/vampire.png', color: '#ff3030',
      desc: 'Живёт за счёт чужой крови. Восстанавливает HP с каждой атаки, уклоняется и регенерирует.',
      stats:    { maxHp: 200, damage: 18, maxMana: 150 },
      passives: ['vampAttackHeal', 'vampDodge', 'vampRegen'],
      actives:  ['vampirism', 'lifeSwap'],
    },

    paladin: {
      name: 'Паладин', portrait: 'assets/classes/palladin.png', color: '#d0a020',
      desc: 'Священный свет усиливает лечение. Излишек исцеления обращается в урон по врагу.',
      stats:    { maxHp: 320, damage: 12, maxMana: 120 },
      passives: ['holyHeal', 'holyOverheal'],
      actives:  ['holyLight', 'divineLight', 'karma', 'angelForm'],
    },

    knight: {
      name: 'Рыцарь', portrait: 'assets/classes/knight.png', color: '#60a8e0',
      desc: 'Держит удар щитом и отвечает контратакой. На грани смерти может устоять.',
      stats:    { maxHp: 390, damage: 14, maxMana: 80 },
      passives: ['block', 'counterBlock', 'lastStand'],
      actives:  ['guardedStrike', 'auraAttack', 'auraDefense'],
    },

    mage: {
      name: 'Маг', portrait: 'assets/classes/mage.png', color: '#c060ff',
      desc: 'Повелитель рун. Двойная мана, магический щит и три вида взрыва гемов.',
      stats:    { maxHp: 260, damage: 16, maxMana: 140 },
      passives: ['arcaneChanneling', 'manaOverflow'],
      actives:  ['manaShield', 'gemExplosion', 'armageddon'],
    },

    warlock: {
      name: 'Чернокнижник', portrait: 'assets/classes/warlock.png', color: '#40e0b0',
      desc: 'Повелитель тёмной магии. Боль питает его силу, забирает силу у врага и обращает против него же.',
      stats:    { maxHp: 280, damage: 13, maxMana: 110 },
      passives: ['painFueled'],
      actives:  ['curse', 'damageReflect', 'soulDrain'],
    },

    deathKnight: {
      name: 'Рыцарь Смерти', portrait: 'assets/classes/death-kniight.png', color: '#909090',
      desc: 'При HP ниже 30% входящий урон снижается. Руны атаки несут Чуму. Может воскреснуть.',
      stats:    { maxHp: 313, damage: 13, maxMana: 90 },
      passives: ['deathShroud', 'plagueMark', 'undying'],
      actives:  ['graveTouch'],
    },

    berserker: {
      name: 'Берсерк', portrait: 'assets/classes/berserk.png', color: '#ff8800',
      desc: 'Ярость растёт с потерей крови. Каждые 2% утраченного HP дают +1 к урону. Руны атаки имеют шанс крита.',
      stats:    { maxHp: 250, damage: 18, maxMana: 80 },
      passives: ['rage', 'berserkerCrit'],
      actives:  ['burnSwords'],
    },

    demon: {
      name: 'Демон', portrait: 'assets/classes/demon.png', color: '#ff5a1a',
      desc: 'Пламенный демон. Жжёт врага, воспламеняет ударами, принимает чужой облик, овладевает противником и забирает душу у ослабленного врага.',
      stats:    { maxHp: 380, damage: 20, maxMana: 250 },
      passives: ['hellPresence', 'fireSword'],
      actives:  ['mirrorForm', 'possess', 'takeSoul'],
    },

  },

  /* ── PASSIVES ───────────────────────────────────── */
  PASSIVES: {

    // ── Берсерк ──
    rage: {
      name: 'Ярость', icon: '🔥',
      desc: 'Каждые 2% утраченного HP дают +1 к урону',
      dmgPerTwoPercent: 1,
      cooldown: 0, // 0 = без отката, срабатывает всегда
    },
    berserkerCrit: {
      name: 'Критический удар', icon: '💢',
      desc: 'Руны атаки имеют 20% шанс нанести ×1.5 урона',
      critChance: 0.20,
      critPower:  1.5,
      cooldown: 0,
    },

    // ── Демон ──
    hellPresence: {
      name: 'Адское присутствие', icon: '🔥',
      desc: 'Каждый ход противник получает урон от огня',
      cooldown: 0,
    },
    fireSword: {
      name: 'Огненный меч', icon: '🗡️',
      desc: 'Удары рунами атаки с шансом 50% воспламеняют противника на 4 хода. Стаки суммируются бесконечно, каждый стак наносит базовый урон демона. Новое наложение не обновляет время старых стаков',
      igniteChance: 0.5,
      turns: 4,
      cooldown: 0,
    },

    // ── Вампир ──
    vampAttackHeal: {
      name: 'Кровопийца', icon: '🩸',
      desc: 'Восстанавливает себе здоровье отнятое у врага',
      healRatio: 1.0,
      cooldown: 0,
    },
    vampDodge: {
      name: 'Тень', icon: '💨',
      desc: '20% шанс уклонения от любой атаки',
      dodgeChance: 0.20,
      cooldown: 0,
    },
    vampRegen: {
      name: 'Регенерация вампира', icon: '🧬',
      desc: 'Восстанавливает 10% макс. HP в начале каждого хода',
      regenPercent: 0.10,
      cooldown: 0, // срабатывает каждый ход
    },

    // ── Паладин ──
    holyHeal: {
      name: 'Святое исцеление', icon: '✨',
      desc: 'Руны исцелений дают на 50% больше HP',
      healMultiplier: 1.5,
      cooldown: 0,
    },
    holyOverheal: {
      name: 'Переизбыток веры', icon: '💫',
      desc: 'Излишек исцеления при полном HP наносит урон врагу',
      cooldown: 0,
    },

    // ── Рыцарь ──
    ironWill: {
      name: 'Железная воля', icon: '🔰',
      desc: 'Получая урон, приобретает броню = 50% от полученного урона',
      armorFromDamage: 0.50,
      cooldown: 0,
    },
    block: {
      name: 'Блок', icon: '🛡️',
      desc: 'С шансом 25% блокирует 50% урона',
      chance:     0.25,
      blockPower: 0.50,
      cooldown: 0,
    },
    counterBlock: {
      name: 'Контратака', icon: '⚔️',
      desc: 'С шансом 25% контратакует, сила контратаки равна 3 рунам атаки',
      chance:     0.25,
      gems:       3,
      cooldown: 0,
    },
    lastStand: {
      name: 'Последний рубеж', icon: '🏰',
      desc: 'С шансом 75% выжывает после получения смертельного урона с 1 HP',
      chance: 0.75,
      surviveHp: 1,
      cooldown: 1,
    },

    // ── Чернокнижник ──
    painFueled: {
      name: 'Боль как топливо', icon: '🖤',
      desc: 'Получаемый урон восполняет ману на 50% от урона',
      manaRatio: 0.50,
      cooldown: 0,
    },

    // ── Маг ──
    arcaneChanneling: {
      name: 'Аркановый канал', icon: '⚗️',
      desc: 'Руны маны дают в 2 раза больше маны',
      manaMultiplier: 2.0,
      cooldown: 0,
    },
    manaOverflow: {
      name: 'Переполнение маны', icon: '🌀',
      desc: 'При полной мане руны кристаллов увеличивают максимум маны на 25% прироста',
      overflowRatio: 0.25,
      cooldown: 0,
    },

    // ── Рыцарь Смерти ──
    deathShroud: {
      name: 'Покров Смерти', icon: '🌑',
      desc: 'При HP ниже 30% входящий урон −30%',
      threshold: 0.30,
      reduction: 0.30,
      cooldown: 0,
    },
    plagueMark: {
      name: 'Метка Чумы', icon: '🦠',
      desc: 'Каждая руна атаки заражает противника чумой на 3 хода: −1% HP/ход. Стаки суммируются бесконечно, таймер обновляется.',
      hpPercent: 0.01,
      turns: 3,
      cooldown: 0,
    },
    undying: {
      name: 'Бессмертный', icon: '🪦',
      desc: 'После смерти воскреснет с 15% HP',
      chance:        1.00,
      revivePercent: 0.15,
      cooldown: 6,
      oncePerBattle: false,
    },

  },

  /* ── ACTIVE SKILLS ──────────────────────────────── */
  SKILLS: {

    // ── Демон ──
    mirrorForm: {
      name: '🎭 Мимикрия', manaCost: 100,
      desc: 'Принимает пассивки, навыки и портрет противника. Свои статы сохраняются, свои пассивки отключаются. Откаты навыков не сбрасываются. Повторное нажатие возвращает свой облик. Откат: 4 хода',
      action: 'MIRROR_FORM',
      params: {},
      cooldown: 4,
    },
    possess: {
      name: '😈 Одержимость', manaCost: 80,
      desc: 'На 3 хода противника тот, кто играет за демона, ходит и за врага. Откат: 6 ходов',
      action: 'POSSESS',
      params: { turns: 3 },
      cooldown: 6,
    },
    takeSoul: {
      name: '☠️ Забрать душу', selectIcon: '☠️', manaCost: 60,
      desc: 'Можно применить, только если у противника 10% HP или меньше. Убивает его без возможности воскрешения или спасения.',
      action: 'TAKE_SOUL',
      offensive: true,
      params: { hpThreshold: 0.10 },
      cooldown: 0,
    },

    // ── Берсерк ──
    burnSwords: {
      name: '🔥 Жажда крови', selectIcon: '⚔️', manaCost: 60,
      desc: 'Активирует все ⚔️ на поле — 12 урона за каждую (с бонусом Ярости)',
      action: 'BURN_TYPE',
      offensive: true,
      params: { gemType: 'sword', damagePerGem: 12 },
      cooldown: 0, // откат в ходах; 0 = можно жать каждый ход при наличии маны
    },

    // ── Вампир ──
    vampirism: {
      name: '🩸 Вампиризм', selectIcon: '🧛', manaCost: 40,
      desc: 'Похищает 30% текущего HP у противника',
      action: 'DRAIN_HP',
      offensive: true,
      params: { drainRatio: 0.30 },
      cooldown: 2,
    },
    lifeSwap: {
      name: '🔄 Обмен жизнями', manaCost: 80,
      desc: 'Обменивается процентами HP с противником',
      action: 'LIFE_SWAP',
      offensive: true,
      params: {},
      cooldown: 4,
    },

    // ── Паладин ──
    holyLight: {
      name: '✨ Святой свет', selectIcon: '🌟', manaCost: 50,
      desc: 'Восстанавливает 40% от максимального HP',
      action: 'HEAL_PERCENT',
      params: { percent: 0.40 },
      cooldown: 0,
    },
    divineLight: {
      name: '☀️ Божественный свет', selectIcon: '☀️', manaCost: 40,
      desc: 'Ослепляет противника на 3 хода. Пока он ослеплён, у паладина 100% уклонение. Откат: 5 ходов',
      action: 'BLIND',
      params: { turns: 3 },
      cooldown: 5,
    },
    karma: {
      name: '☯️ Карма', selectIcon: '☯️', manaCost: 40,
      desc: 'На 3 хода атакующий навык противника, на который тратится мана, наносит ему урон, равный этой стоимости. Пассивки, доты и удары рунами не считаются. Откат: 5 ходов',
      action: 'KARMA',
      params: { turns: 3 },
      cooldown: 5,
    },
    angelForm: {
      name: '👼 Ангельский облик', selectIcon: '👼', manaCost: 110,
      desc: 'На 4 хода принимает облик ангела. Навыки паладина пропадают, а текущее и максимальное HP, урон, текущая и максимальная мана вырастают в 3 раза. Дебафы и доты не накладываются, в начале своего хода восстанавливает 15% HP, весь получаемый урон уменьшается на 30%. Откат: 10 ходов',
      action: 'ANGEL_FORM',
      params: { turns: 4, mult: 3, portrait: 'assets/classes/palladin-angel.png' },
      cooldown: 10,
    },

    // ── Рыцарь ──
    guardedStrike: {
      name: '🛡️ Глухая оборона', selectIcon: '🧱', manaCost: 60,
      desc: 'Следующие 3 хода: Блок и Контратака срабатывают с шансом 100%',
      action: 'GUARD',
      params: { turns: 3 },
      cooldown: 5,
    },
    
    auraAttack: {
      name: '⚔️ Аура атаки', selectIcon: '🗡️', manaCost: 0,
      desc: 'Пока включена, руны брони наносят урон противнику. Переключение — раз за ход',
      action: 'TOGGLE_AURA',
      aura: true,
      params: { aura: 'attack' },
      cooldown: 0,
    },
    auraDefense: {
      name: '🛡️ Аура защиты', selectIcon: '🔰', manaCost: 0,
      desc: 'Пока включена, руны брони дают в два раза больше брони. Переключение — раз за ход',
      action: 'TOGGLE_AURA',
      aura: true,
      params: { aura: 'defense' },
      cooldown: 0,
    },

    // ── Чернокнижник ──
    curse: {
      name: '🩻 Проклятье', manaCost: 30,
      desc: 'Проклятие наносит урон равный 10% HP врага в течении 4 ходов. Повторное наложение обновляет таймер',
      action: 'CURSE',
      params: { turns: 4, hpPercent: 0.1 },
      cooldown: 0,
    },
    damageReflect: {
      name: '🪞 Отражение', manaCost: 65,
      desc: 'На 3 хода отражает весь входящий урон и дебафы обратно на противника без повреждений для себя',
      action: 'DAMAGE_REFLECT',
      params: { turns: 3 },
      cooldown: 6,
    },
    soulDrain: {
      name: '💀 Вытягивание души', manaCost: 55,
      desc: 'Забирает у врага 10% всех ресурсов и характеристик на весь бой, стакается бесконечно',
      action: 'SOUL_DRAIN',
      offensive: true,
      params: {},
      cooldown: 1,
    },

    // ── Маг ──
    manaShield: {
      name: '🔮 Щит маны', manaCost: 50,
      desc: 'На 2 хода: входящий урон и урон дебаффов поглощается маной вместо HP',
      action: 'MANA_SHIELD',
      params: { turns: 2 },
      cooldown: 0,
    },
    gemExplosion: {
      name: '💥 Взрыв рун', manaCost: 70,
      desc: 'Взрывает все руны случайного типа — каждая даёт свой обычный эффект',
      action: 'EXPLODE_RANDOM',
      offensive: true,
      params: {},
      cooldown: 0,
    },
    armageddon: {
      name: '☄️ Армагеддон', manaCost: 200,
      desc: 'Взрывает ВСЕ руны на поле — каждая даёт свой обычный эффект',
      action: 'ARMAGEDDON',
      offensive: true,
      params: {},
      cooldown: 3,
    },

    // ── Рыцарь Смерти ──
    graveTouch: {
      name: '💀 Прикосновение Могилы', manaCost: 50,
      desc: 'Превращает все руны исцеления 🧪 на поле в руны атаки ⚔️',
      action: 'CONVERT_HEAL_TO_SWORD',
      params: {},
      cooldown: 0,
    },

  },

  /* ── ENEMY VARIANTS ─────────────────────────────── */
  ENEMY_VARIANTS: {
    berserker:   { name: 'Берсерк',        portrait: 'assets/classes/berserk.png' },
    vampire:     { name: 'Вампир',         portrait: 'assets/classes/vampire.png' },
    paladin:     { name: 'Паладин',        portrait: 'assets/classes/palladin.png' },
    knight:      { name: 'Рыцарь',         portrait: 'assets/classes/knight.png' },
    mage:        { name: 'Маг',            portrait: 'assets/classes/mage.png' },
    warlock:     { name: 'Чернокнижник',   portrait: 'assets/classes/warlock.png' },
    deathKnight: { name: 'Рыцарь Смерти',  portrait: 'assets/classes/death-kniight.png' },
    demon:       { name: 'Демон',          portrait: 'assets/classes/demon.png' },
  },

};