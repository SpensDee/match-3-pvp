/* ══ SHORTHAND ══════════════════════════════════════ */
const GC = window.GAME_CONFIG;

function turnsLabel(n){
  const a = Math.abs(n) % 100, b = a % 10;
  if(a > 10 && a < 20) return `${n} ходов`;
  if(b === 1) return `${n} ход`;
  if(b >= 2 && b <= 4) return `${n} хода`;
  return `${n} ходов`;
}

function statusBadgeHtml(icon, name, turns, stacks, desc=''){
  const stackHtml = stacks ? `<span class="status-stacks">${stacks}</span>` : '';
  const timeHtml = turns ? `<span class="status-time">${turns}</span>` : '';
  const bits = [];
  if(stacks) bits.push(`Стаки: ${stacks}`);
  if(turns) bits.push(`Осталось: ${turnsLabel(turns)}`);
  const detail = [desc, bits.join('. ')].filter(Boolean).join(' ');
  return `<span class="status-icon">${icon}</span><span class="status-label">${name}</span>${stackHtml}${timeHtml}${battleTipHtml(name, detail)}`;
}

function escapeHtml(value){
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function battleTipHtml(name, desc, cooldown=0, mana=null){
  const cleanDesc = cooldown > 0
    ? String(desc).replace(/\s*Откат:\s*\d+\s*ход(?:ов|а)?\.?\s*$/i, '').trim()
    : desc;
  const manaHtml = mana == null
    ? ''
    : `<span class="battle-tip-mana">${mana > 0 ? `${mana} маны` : 'Без маны'}</span>`;
  const cd = cooldown > 0
    ? `<span class="battle-tip-cd">Откат: ${turnsLabel(cooldown)}</span>`
    : '';
  return `<span class="battle-tip"><span class="battle-tip-name">${name}</span>${manaHtml}<span class="battle-tip-desc">${cleanDesc}</span>${cd}</span>`;
}

/* ══ SOUND MANAGER ═══════════════════════════════════ */
class SoundManager {
  constructor(){
    this.sounds = {};
    this.enabled = true;
    this._load('click', 'assets/sounds/gems.wav');
  }
  _load(name, src){
    const audio = new Audio(src);
    audio.preload = 'auto';
    this.sounds[name] = audio;
  }
  play(name, vol=0.4){
    if(!this.enabled || !this.sounds[name]) return;
    const s = this.sounds[name].cloneNode();
    s.volume = vol;
    s.play().catch(()=>{});
  }
  loadSound(name, src){ this._load(name, src); }
  toggle(){ this.enabled = !this.enabled; return this.enabled; }
}
const SFX = new SoundManager();

/* ═══════════════════════════════════════════════════
   MODULE: EventBus
═══════════════════════════════════════════════════ */
class EventBus {
  constructor(){ this._m={}; }
  on(e,f){ (this._m[e]??=[]).push(f); return this; }
  emit(e,d){ (this._m[e]||[]).forEach(f=>f(d)); }
}

/* ═══════════════════════════════════════════════════
   MODULE: Gem
═══════════════════════════════════════════════════ */
const GEM_TYPES = ['sword','potion','crystal','shield'];
const GEM_EMOJI = { sword:'⚔️', potion:'🧪', crystal:'💎', shield:'🛡️' };
const GEM_CLASS = { sword:'gem-sword', potion:'gem-potion', crystal:'gem-crystal', shield:'gem-shield' };
const GEM_IMG = { sword:'assets/gems/gem-attack.png', potion:'assets/gems/gem-health.png', crystal:'assets/gems/gem-mana.png', shield:'assets/gems/gem-armor.png' };

class Gem {
  constructor(type){ this.type = type; }
  static random(){ return new Gem(GEM_TYPES[Math.floor(Math.random()*GEM_TYPES.length)]); }
}

/* ═══════════════════════════════════════════════════
   MODULE: Character  (base class for Player and AI)
═══════════════════════════════════════════════════ */
class Character {
  constructor(classId, cfg={}){
    this.classId  = classId;
    const clsCfg  = GC.CLASSES[classId] || {};
    const merged  = { ...GC.BASE_STATS, ...clsCfg.stats };

    this.name     = cfg.name     ?? clsCfg.name     ?? 'Unknown';
    this.portrait = cfg.portrait ?? clsCfg.portrait ?? '👤';
    this.maxHp    = merged.maxHp;
    this.hp       = this.maxHp;
    this.maxMana  = merged.maxMana;
    this.mana     = 0;

    this.damage      = merged.damage;
    this.critChance  = merged.critChance;
    this.critPower   = merged.critPower;
    this.dodgeChance = merged.dodgeChance;
    this.blockChance = merged.blockChance;
    this.blockPower  = merged.blockPower;
    this.regen       = merged.regen;
    this._lastRegen  = 0;
    this.baseArmor   = merged.baseArmor;
    this.tempArmor   = 0;

    this.passives  = [...(clsCfg.passives || [])];
    this.actives   = [...(clsCfg.actives  || [])];

    // Apply passive stat overrides
    for(const pid of this.passives){
      const p = GC.PASSIVES[pid];
      if(!p) continue;
      if(p.dodgeChance !== undefined) this.dodgeChance = p.dodgeChance;
      if(p.critChance  !== undefined) this.critChance  = p.critChance;
      if(p.critPower   !== undefined) this.critPower   = p.critPower;
      if(p.chance !== undefined && pid === 'block') this.blockChance = p.chance;
      if(p.blockPower !== undefined && pid === 'block') this.blockPower = p.blockPower;
    }

    // Per-turn state counters
    this.stunTurns          = 0;
    this.blindTurns         = 0;
    this.counterBlockTurns  = 0;
    this.aura               = null;
    this.auraToggledThisTurn = false;
    this.manaShieldTurns    = 0;
    this.reflectTurns       = 0;
    this.karmaTurns         = 0;
    this.angelActive        = false;
    this.angelTurns         = 0;
    this.angelMult          = 3;
    this.angelSavedActives  = null;
    this.angelSavedPortrait = null;
    this._angelEnded        = false;
    this.lastStandTurns     = 0;  // Cooldown for Last Stand (starts at 0 = ready)
    this.lastStandUsedOnce  = false;  // Track if lastStand has been used at least once
    this.skillCooldowns     = {};
    this._skillCdFresh      = new Set();
    this.passiveCooldowns   = {};
    this.mimicActive        = false;
    this.mimicClassId       = null;
    this.possessTurns       = 0;
    this.nativePassives     = [...this.passives];
    this.nativeActives      = [...this.actives];
    this.nativePortrait     = this.portrait;
    this.nativeMods         = {
      critChance: this.critChance, critPower: this.critPower,
      dodgeChance: this.dodgeChance, blockChance: this.blockChance, blockPower: this.blockPower,
    };
    this.curse              = null;
    this.plagueStacks       = 0;
    this.plagueTurns        = 0;
    this.plagueLastTick     = 0;
    this.plagueLastShielded = 0;
    this.plagueLastReflected = 0;
    this.igniteStacks       = 0;
    this.igniteDamage       = 0;
    this.igniteTimers       = [];
    this.igniteLastStacks   = 0;
    this.igniteLastTick     = 0;
    this.igniteLastShielded = 0;
    this.igniteLastReflected = 0;
    this._revived           = false;
    this._undyingPhase      = null;

    this.isAlive        = true;
    this.totalDmgDealt  = 0;
    this.totalHealed    = 0;
  }

  get armor(){ return this.baseArmor + this.tempArmor; }

  getRageBonus(){
    if(!this.passives.includes('rage')) return 0;
    const hpLostPct = (1 - this.hp / this.maxHp) * 100;
    return Math.floor(hpLostPct / 2) * GC.PASSIVES.rage.dmgPerTwoPercent;
  }

  getCombatDamage(){
    return this.damage + this.getRageBonus();
  }

  getSkillCooldown(skillId){ return this.skillCooldowns[skillId] || 0; }

  canUseSkill(skillId, opponent = null){
    const sk = GC.SKILLS[skillId];
    if(!sk) return false;
    if(skillId === 'mirrorForm' && this.mimicActive) return true;
    if(sk.aura) return !this.auraToggledThisTurn;
    if(this.mana < sk.manaCost) return false;
    if(this.getSkillCooldown(skillId) > 0) return false;
    if(sk.action === 'TAKE_SOUL'){
      if(!opponent?.isAlive || opponent.maxHp <= 0) return false;
      if(opponent.hp > opponent.maxHp * (sk.params?.hpThreshold ?? 0.10)) return false;
    }
    if(sk.action === 'POSSESS' && opponent?.angelActive) return false;
    return true;
  }

  _applyPassiveStats(passives){
    for(const pid of passives){
      const p = GC.PASSIVES[pid];
      if(!p) continue;
      if(p.dodgeChance !== undefined) this.dodgeChance = p.dodgeChance;
      if(p.critChance  !== undefined) this.critChance  = p.critChance;
      if(p.critPower   !== undefined) this.critPower   = p.critPower;
      if(p.chance !== undefined && pid === 'block') this.blockChance = p.chance;
      if(p.blockPower !== undefined && pid === 'block') this.blockPower = p.blockPower;
    }
  }

  enterMimic(target){
    const formId = target.classId;
    const form = GC.CLASSES[formId] || {};
    this.mimicActive = true;
    this.mimicClassId = formId;
    this.passives = [...(form.passives || [])];
    this.actives = ['mirrorForm', ...(form.actives || [])];
    this.portrait = target.portrait || form.portrait || this.nativePortrait;
    this.critChance = this.nativeMods.critChance;
    this.critPower = this.nativeMods.critPower;
    this.dodgeChance = this.nativeMods.dodgeChance;
    this.blockChance = this.nativeMods.blockChance;
    this.blockPower = this.nativeMods.blockPower;
    this._applyPassiveStats(this.passives);
    if(!this.actives.some(id => GC.SKILLS[id]?.aura)) this.aura = null;
  }

  leaveMimic(){
    this.mimicActive = false;
    this.mimicClassId = null;
    this.passives = [...this.nativePassives];
    this.actives = [...this.nativeActives];
    this.portrait = this.nativePortrait;
    this.critChance = this.nativeMods.critChance;
    this.critPower = this.nativeMods.critPower;
    this.dodgeChance = this.nativeMods.dodgeChance;
    this.blockChance = this.nativeMods.blockChance;
    this.blockPower = this.nativeMods.blockPower;
    this.aura = null;
  }

  enterAngelForm(turns, mult, portrait){
    if(this.angelActive) return false;
    const m = mult || 3;
    this.angelSavedActives = [...this.actives];
    this.angelSavedPortrait = this.portrait;
    this.angelMult = m;
    this.maxHp = Math.round(this.maxHp * m);
    this.hp = Math.round(this.hp * m);
    this.damage = Math.round(this.damage * m);
    this.maxMana = Math.round(this.maxMana * m);
    this.mana = Math.round(this.mana * m);
    this.actives = [];
    if(portrait) this.portrait = portrait;
    this.angelTurns = turns;
    this.angelActive = true;
    this._angelEnded = false;
    this.clearDebuffs();
    return true;
  }

  clearDebuffs(){
    this.stunTurns = 0;
    this.blindTurns = 0;
    this.curse = null;
    this.plagueStacks = 0;
    this.plagueTurns = 0;
    this.igniteStacks = 0;
    this.igniteDamage = 0;
    this.igniteTimers = [];
  }

  blocksDebuffs(){
    return !!this.angelActive;
  }

  reduceIncomingDamage(amount){
    const dmg = Math.max(0, Math.round(amount));
    if(!this.angelActive || dmg <= 0) return dmg;
    return Math.round(dmg * 0.7);
  }

  leaveAngelForm(){
    if(!this.angelActive) return;
    const m = this.angelMult || 3;
    this.maxHp = Math.max(1, Math.round(this.maxHp / m));
    this.hp = Math.max(0, Math.min(this.maxHp, Math.round(this.hp / m)));
    if(this.isAlive && this.hp < 1) this.hp = 1;
    this.maxMana = Math.max(0, Math.round(this.maxMana / m));
    this.mana = Math.max(0, Math.min(this.maxMana, Math.round(this.mana / m)));
    this.damage = Math.max(0, Math.round(this.damage / m));
    this.actives = [...(this.angelSavedActives || this.nativeActives || [])];
    this.portrait = this.angelSavedPortrait || this.nativePortrait;
    this.angelActive = false;
    this.angelTurns = 0;
    this.angelSavedActives = null;
    this.angelSavedPortrait = null;
    this._angelEnded = true;
  }

  startSkillCooldown(skillId){
    const cd = GC.SKILLS[skillId]?.cooldown;
    if(!cd) return;
    this.skillCooldowns[skillId] = cd;
    this._skillCdFresh.add(skillId);
  }

  getPassiveCooldown(passiveId){ return this.passiveCooldowns[passiveId] || 0; }

  canTriggerPassive(passiveId){
    const cd = GC.PASSIVES[passiveId]?.cooldown ?? 0;
    if(!cd) return true;
    return this.getPassiveCooldown(passiveId) <= 0;
  }

  startPassiveCooldown(passiveId){
    const cd = GC.PASSIVES[passiveId]?.cooldown;
    if(!cd) return;
    this.passiveCooldowns[passiveId] = cd;
    if(passiveId === 'lastStand') this.lastStandTurns = cd;
  }

  /* Full defensive pipeline. Pass attacker for counter-attack. */
  receiveDamage(rawDmg, attacker = null, bypassReflect = false, opts = {}){
    const allowCounter = opts.allowCounter === true;
    this._revived = false;
    this._lastStandUsed = false;

    // 0. Reflect (Warlock)
    if(!bypassReflect && this.reflectTurns > 0 && attacker && rawDmg > 0){
      attacker.hp = Math.max(0, attacker.hp - rawDmg);
      if(attacker.hp === 0) attacker.isAlive = false;
      attacker.totalDmgDealt += rawDmg;
      return { dodged:false, blocked:false, damage:0, counter:false, counterDamage:0, shielded:0, reflected: rawDmg, armorAbsorbed:0, hitHp:false };
    }

    // 1. Dodge. A blinded attacker always misses.
    const dodgeChance = attacker?.blindTurns > 0 ? 1 : this.dodgeChance;
    if(Math.random() < dodgeChance)
      return { dodged:true, blocked:false, damage:0, counter:false, counterDamage:0, shielded:0, reflected:0, armorAbsorbed:0, hitHp:false };

    rawDmg = this.reduceIncomingDamage(rawDmg);

    // 2. Death Shroud (Death Knight)
    if(this.passives.includes('deathShroud') && rawDmg > 0){
      const ds    = GC.PASSIVES.deathShroud;
      const hpPct = this.hp / this.maxHp;
      if(hpPct < (ds.threshold ?? 0.30))
        rawDmg = Math.round(rawDmg * (1 - (ds.reduction ?? 0.30)));
    }

    // 3. Mana shield (Mage)
    const shieldHit = this.absorbWithManaShield(rawDmg);
    const shielded  = shieldHit.shielded;
    rawDmg          = shieldHit.damage;
    if(shielded > 0 && rawDmg <= 0)
      return { dodged:false, blocked:false, damage:0, counter:false, counterDamage:0, shielded, reflected:0, armorAbsorbed:0, hitHp:false };

    let dmg = rawDmg;
    let blocked = false;
    let counter = false;
    let counterDamage = 0;

    // 4. Block + Counter (Knight) — independent rolls; Guard makes both 100%
    const guardUp = this.counterBlockTurns > 0;
    const hasBlockPassive = this.passives.includes('block');
    const hasCounterPassive = this.passives.includes('counterBlock');
    const blockChance = guardUp && hasBlockPassive ? 1.0 : this.blockChance;
    const counterChance = guardUp && hasCounterPassive ? 1.0
                        : (hasCounterPassive ? (GC.PASSIVES.counterBlock.chance ?? 0.25) : 0);

    if(blockChance > 0 && Math.random() < blockChance){
      dmg     = Math.round(dmg * (1 - this.blockPower));
      blocked = true;
    }
    if(allowCounter && counterChance > 0 && Math.random() < counterChance){
      counter = true;
      if(attacker){
        const gems = GC.PASSIVES.counterBlock?.gems ?? 3;
        const rawCounter = this.damage * gems;
        const postArmor  = Math.max(0, rawCounter - attacker.armor);
        attacker.hp      = Math.max(0, attacker.hp - postArmor);
        if(attacker.hp === 0) attacker.isAlive = false;
        counterDamage    = postArmor;
      }
    }

    // 5. Armor mitigation — minimum 1 damage always gets through
    //    FIX: armor is consumed by the damage it absorbs
    const dmgBeforeArmor = dmg;
    const armorBefore    = this.armor;
    const fullyBlockedByArmor = armorBefore > 0 && dmgBeforeArmor <= armorBefore;
    dmg = Math.max(1, Math.round(dmg - this.armor));
    const armorAbsorbed = dmgBeforeArmor - dmg;
    if (armorAbsorbed > 0) {
      const fromTemp = Math.min(this.tempArmor, armorAbsorbed);
      this.tempArmor = Math.max(0, this.tempArmor - fromTemp);
      this.baseArmor = Math.max(0, this.baseArmor - (armorAbsorbed - fromTemp));
    }

    // 6. Apply HP damage
    this.hp = Math.max(0, this.hp - dmg);
    this._resolveLethal();

    // 7. Iron Will (Knight)
    if(this.passives.includes('ironWill') && dmg > 0)
      this.tempArmor += Math.round(dmg * GC.PASSIVES.ironWill.armorFromDamage);

    // 8. Pain Fueled (Warlock)
    if(this.passives.includes('painFueled') && dmg > 0)
      this.gainMana(Math.round(dmg * GC.PASSIVES.painFueled.manaRatio));

    return { dodged:false, blocked, damage:dmg, counter, counterDamage, shielded, reflected:0, armorAbsorbed, hitHp: dmg > 0 && !fullyBlockedByArmor };
  }

  heal(amount){
    const a = Math.min(Math.round(amount), this.maxHp - this.hp);
    this.hp += a;
    this.totalHealed += a;
    return a;
  }
  gainMana(amount){ const a = Math.min(Math.round(amount), this.maxMana - this.mana); this.mana += a; return a; }
  gainTempArmor(a){ this.tempArmor += Math.round(a); }

  absorbWithManaShield(amount){
    let dmg = Math.max(0, Math.round(amount));
    let shielded = 0;
    if(this.manaShieldTurns > 0 && this.mana > 0 && dmg > 0){
      shielded = Math.min(this.mana, dmg);
      this.mana -= shielded;
      dmg -= shielded;
    }
    return { damage: dmg, shielded };
  }

  _resolveLethal(){
    const lastStandCfg = GC.PASSIVES.lastStand || {};
    if(this.hp === 0 && this.passives.includes('lastStand') && this.canTriggerPassive('lastStand')
       && Math.random() < (lastStandCfg.chance ?? 0.75)){
      this.hp = Math.max(1, lastStandCfg.surviveHp ?? 1);
      this.isAlive = true;
      this._lastStandUsed = true;
      this.lastStandUsedOnce = true;
      this.startPassiveCooldown('lastStand');
    }
    if(this.hp === 0) this.isAlive = false;
    if(!this.isAlive && this.passives.includes('undying') && this.canTriggerPassive('undying')){
      const ud = GC.PASSIVES.undying;
      if(Math.random() < ud.chance){
        this.hp       = Math.round(this.maxHp * ud.revivePercent);
        this.isAlive  = true;
        this._revived = true;
        this.startPassiveCooldown('undying');
        if(ud.oncePerBattle) this.passives = this.passives.filter(p => p !== 'undying');
      }
    }
  }

  canReflectDebuff(attacker){
    return this.reflectTurns > 0 && attacker && attacker !== this;
  }

  applyPlague(stacks, turns){
    if(this.blocksDebuffs()) return false;
    this.plagueStacks += stacks;
    this.plagueTurns = turns;
    return true;
  }

  applyIgnite(turns, damage){
    if(this.blocksDebuffs()) return false;
    if(!Array.isArray(this.igniteTimers)) this.igniteTimers = [];
    this.igniteTimers.push(turns);
    this.igniteStacks = this.igniteTimers.length;
    this.igniteDamage = damage;
    return true;
  }

  applyCurse(turns, hpPercent){
    if(this.blocksDebuffs()) return false;
    const refreshed = !!this.curse;
    this.curse = { turns, hpPercent, lastTick:0, lastShielded:0, lastReflected:0 };
    return refreshed;
  }

  applyStun(turns){
    if(this.blocksDebuffs()) return false;
    this.stunTurns += turns;
    return true;
  }

  applyBlind(turns){
    if(this.blocksDebuffs()) return false;
    this.blindTurns = Math.max(this.blindTurns, turns);
    return true;
  }

  applyDotDamage(amount, attacker = null){
    // DoTs never provoke Knight counter; only rune hits do.
    const dmg = this.reduceIncomingDamage(amount);
    if(this.angelActive) return { damage:0, shielded:0, reflected:0 };
    if(this.reflectTurns > 0 && attacker && dmg > 0){
      attacker.hp = Math.max(0, attacker.hp - dmg);
      attacker._resolveLethal();
      attacker.totalDmgDealt += dmg;
      return { damage:0, shielded:0, reflected:dmg };
    }
    const absorbed = this.absorbWithManaShield(dmg);
    if(absorbed.damage > 0){
      this.hp = Math.max(0, this.hp - absorbed.damage);
      this._resolveLethal();
    }
    return { damage:absorbed.damage, shielded:absorbed.shielded, reflected:0 };
  }

  tickTurn(opponent = null){
    this._revived = false;
    this._lastStandUsed = false;
    this.auraToggledThisTurn = false;
    // Passive cooldowns tick once per own turn, before DoTs can retrigger them.
    for(const pid of Object.keys(this.passiveCooldowns)){
      if(this.passiveCooldowns[pid] > 0) this.passiveCooldowns[pid]--;
    }
    this.lastStandTurns = this.getPassiveCooldown('lastStand');
    this._lastRegen = 0;
    if(this.passives.includes('vampRegen')){
      this._lastRegen = this.heal(Math.round(this.maxHp * GC.PASSIVES.vampRegen.regenPercent));
    } else if(this.regen > 0){
      this._lastRegen = this.heal(this.regen);
    }
    this.tempArmor = Math.max(0, this.tempArmor - GC.EFFECTS.armorDecayPerTurn);
    if(this.angelActive) this.clearDebuffs();
    if(this.curse && this.curse.turns > 0){
      const curseDmg = Math.round(this.maxHp * this.curse.hpPercent);
      const absorbed = this.applyDotDamage(curseDmg, opponent);
      this.curse.turns--;
      this.curse.lastTick = absorbed.damage;
      this.curse.lastShielded = absorbed.shielded;
      this.curse.lastReflected = absorbed.reflected;
    }
    this.plagueLastTick = 0;
    this.plagueLastShielded = 0;
    this.plagueLastReflected = 0;
    if(this.plagueStacks > 0 && this.plagueTurns > 0){
      const plagueDmg     = Math.round(this.maxHp * GC.PASSIVES.plagueMark.hpPercent * this.plagueStacks);
      const absorbed      = this.applyDotDamage(plagueDmg, opponent);
      this.plagueTurns--;
      this.plagueLastTick = absorbed.damage;
      this.plagueLastShielded = absorbed.shielded;
      this.plagueLastReflected = absorbed.reflected;
      if(this.plagueTurns <= 0){ this.plagueStacks = 0; this.plagueTurns = 0; }
    }
    this.igniteLastTick = 0;
    this.igniteLastShielded = 0;
    this.igniteLastReflected = 0;
    if(this.igniteTimers.length > 0 && this.igniteDamage > 0){
      this.igniteStacks = this.igniteTimers.length;
      this.igniteLastStacks = this.igniteStacks;
      const igniteDmg = this.igniteDamage * this.igniteStacks;
      const absorbed  = this.applyDotDamage(igniteDmg, opponent);
      this.igniteLastTick = absorbed.damage;
      this.igniteLastShielded = absorbed.shielded;
      this.igniteLastReflected = absorbed.reflected;
      this.igniteTimers = this.igniteTimers.map(t => t - 1).filter(t => t > 0);
      this.igniteStacks = this.igniteTimers.length;
      if(this.igniteStacks <= 0){
        this.igniteTimers = [];
        this.igniteDamage = 0;
      }
    }
    if(this.counterBlockTurns > 0) this.counterBlockTurns--;
    if(this.manaShieldTurns   > 0) this.manaShieldTurns--;
    if(this.reflectTurns      > 0) this.reflectTurns--;
    if(this.karmaTurns        > 0) this.karmaTurns--;
    if(this.blindTurns        > 0) this.blindTurns--;
    if(this.angelTurns        > 0){
      this.angelTurns--;
      if(this.angelTurns <= 0) this.leaveAngelForm();
    }
    for(const skillId of Object.keys(this.skillCooldowns)){
      if(this._skillCdFresh.has(skillId)) continue;
      if(this.skillCooldowns[skillId] > 0) this.skillCooldowns[skillId]--;
    }
    this._skillCdFresh.clear();
  }

  chooseBestMove(board){
    const hpPct    = this.hp / this.maxHp;
    const priority = hpPct < 0.35
      ? ['potion','shield','sword','crystal']
      : ['sword','crystal','shield','potion'];
    const S = GC.BOARD_SIZE;
    let bestMove=null, bestScore=-1;
    const tryDir=(r1,c1,r2,c2)=>{
      const sc = this._scoreSwap(board,r1,c1,r2,c2,priority);
      if(sc > bestScore){ bestScore=sc; bestMove={r1,c1,r2,c2}; }
    };
    for(let r=0;r<S;r++) for(let c=0;c<S;c++){
      if(c<S-1) tryDir(r,c,r,c+1);
      if(r<S-1) tryDir(r,c,r+1,c);
    }
    if(!bestMove || bestScore <= 0){
      for(let r=0;r<S;r++) for(let c=0;c<S;c++){
        if(c<S-1 && board.canSwap(r,c,r,c+1)) return {r1:r,c1:c,r2:r,c2:c+1};
        if(r<S-1 && board.canSwap(r,c,r+1,c)) return {r1:r,c1:c,r2:r+1,c2:c};
      }
    }
    return bestMove;
  }

  _scoreSwap(board,r1,c1,r2,c2,priority){
    const grid = board.grid.map(row=>row.map(g=>g?g.type:null));
    [grid[r1][c1],grid[r2][c2]] = [grid[r2][c2],grid[r1][c1]];
    const matches = board.matchScan(grid);
    if(!matches.length) return 0;
    let score = 0;
    for(const m of matches){
      const pi = priority.indexOf(m.type);
      score += m.gems.length * (1 + (4-Math.max(0,pi)) * 0.18);
    }
    return score;
  }

  chooseSkill(opponent){
    const myPct   = this.hp / this.maxHp;
    const ordered = myPct < 0.45
      ? ['takeSoul','possess','mirrorForm','vampirism','lifeSwap','holyLight','angelForm','karma','guardedStrike','auraDefense','manaShield',
         'divineLight','curse','damageReflect','soulDrain',
         'burnSwords','graveTouch','gemExplosion','armageddon']
      : ['takeSoul','possess','mirrorForm','burnSwords','graveTouch','armageddon','gemExplosion',
         'angelForm','curse','divineLight','damageReflect','soulDrain','vampirism',
         'auraAttack','guardedStrike','manaShield','karma','lifeSwap','holyLight'];

    for(const id of ordered){
      if(!this.actives.includes(id)) continue;
      const sk = GC.SKILLS[id];
      if(!sk || !this.canUseSkill(id, opponent)) continue;
      if(sk.aura && this.aura === sk.params.aura) continue;
      if(id === 'mirrorForm' && this.mimicActive) continue;
      if(id === 'possess' && this.possessTurns > 0) continue;
      if(id === 'lifeSwap'){
        const theirPct = opponent.hp / opponent.maxHp;
        if(myPct >= theirPct) continue;
      }
      return id;
    }
    return null;
  }
}

/* ═══════════════════════════════════════════════════
   MODULE: Player
═══════════════════════════════════════════════════ */
class Player extends Character {
  constructor(classId, cfg={}){ super(classId, cfg); this.turnCount = 0; }
  onTurnEnd(opponent){ this.tickTurn(opponent); this.turnCount++; }
}

/* ═══════════════════════════════════════════════════
   MODULE: AIPlayer
═══════════════════════════════════════════════════ */
class AIPlayer extends Character {
  constructor(classId, cfg={}){ super(classId, cfg); }
  onTurnEnd(opponent){ this.tickTurn(opponent); }
}

/* ═══════════════════════════════════════════════════
   MODULE: BattleEngine
═══════════════════════════════════════════════════ */
class BattleEngine {
  static _scale(base, count){
    return base * (1 + Math.max(0, count-3) * 0.5);
  }

  static calcDamage(attacker, count){
    const baseDmg = attacker.getCombatDamage();

    const raw  = BattleEngine._scale(count * baseDmg, count);
    const crit = attacker.critChance > 0 && Math.random() < attacker.critChance;
    return { raw: Math.round(crit ? raw*attacker.critPower : raw), crit };
  }

  static calcHeal(count){
    const fx = GC.EFFECTS;
    return Math.round(fx.healPerGem * count * (1 + Math.max(0,count-3) * fx.healScale));
  }
  static calcMana(count){ return Math.round(count * GC.EFFECTS.manaPerGem); }
  static calcArmor(count){ return count * GC.EFFECTS.armorPerGem; }
}

/* ═══════════════════════════════════════════════════
   MODULE: EffectResolver
═══════════════════════════════════════════════════ */
class EffectResolver {
  applyHealWithOverheal(atk, def, intended){
    const actual = atk.heal(intended);
    let overhealDmg = 0;
    let reflected = 0;
    let revived = false;
    if(atk.passives.includes('holyOverheal')){
      const overflow = intended - actual;
      if(overflow > 0){
        const res = def.receiveDamage(overflow, atk);
        overhealDmg = res.damage;
        reflected = res.reflected;
        revived = def._revived;
        atk.totalDmgDealt += overhealDmg;
      }
    }
    return { actual, overhealDmg, reflected, revived };
  }

  resolve(matches, attacker, defender, cascadeMult=1){
    const grouped = {};
    for(const m of matches) grouped[m.type] = (grouped[m.type]||0) + m.gems.length;
    return Object.entries(grouped)
      .flatMap(([t,c]) => {
        const applied = this._apply(t,c,attacker,defender,cascadeMult);
        if(!applied) return [];
        return Array.isArray(applied) ? applied : [applied];
      });
  }

  _apply(type, count, atk, def, mult){
    switch(type){
      case 'sword':
        return this._applySwordDamage(atk, def, count, mult, type);

      case 'potion': {
        let healAmt = BattleEngine.calcHeal(count) * mult;
        if(atk.passives.includes('holyHeal')) healAmt *= GC.PASSIVES.holyHeal.healMultiplier;
        const { actual, overhealDmg, reflected } = this.applyHealWithOverheal(atk, def, Math.round(healAmt));
        return { type, effect:'heal', value:actual, overhealDmg, reflected };
      }

      case 'crystal': {
        let manaGain = Math.round(BattleEngine.calcMana(count));
        if(atk.passives.includes('arcaneChanneling'))
          manaGain = Math.round(manaGain * GC.PASSIVES.arcaneChanneling.manaMultiplier);
        let maxManaBonus = 0;
        const room = Math.max(0, atk.maxMana - atk.mana);
        const overflowGain = Math.max(0, manaGain - room);
        if(atk.passives.includes('manaOverflow') && overflowGain > 0){
          maxManaBonus = Math.round(overflowGain * GC.PASSIVES.manaOverflow.overflowRatio);
          atk.maxMana += maxManaBonus;
        }
        const v = atk.gainMana(manaGain);
        return { type, effect:'mana', value:v, maxManaBonus };
      }

      case 'shield': {
        let v = Math.round(BattleEngine.calcArmor(count));
        if(atk.aura === 'defense') v *= 2;
        atk.gainTempArmor(v);
        const armorRes = { type, effect:'armor', value:v };
        if(atk.aura === 'attack')
          return [armorRes, this._applySwordDamage(atk, def, count, mult, type)];
        return armorRes;
      }
    }
    return null;
  }

  _applySwordDamage(atk, def, count, mult, type){
    let { raw, crit } = BattleEngine.calcDamage(atk, count);
    let finalRaw = Math.round(raw * mult);
    const res      = def.receiveDamage(finalRaw, atk, false, { allowCounter: true });
    atk.totalDmgDealt += res.damage;

    let vampHeal = 0;
    if(atk.passives.includes('vampAttackHeal') && res.hitHp && res.damage > 0){
      vampHeal = atk.heal(Math.round(res.damage * GC.PASSIVES.vampAttackHeal.healRatio));
    }

    const reflectedHit = res.reflected > 0;
    const debuffTarget = reflectedHit && def.canReflectDebuff(atk) ? atk : def;

    let plagueApplied = false;
    if(atk.passives.includes('plagueMark') && (res.damage > 0 || reflectedHit)){
      const pm = GC.PASSIVES.plagueMark;
      plagueApplied = debuffTarget.applyPlague(count, pm.turns);
    }

    let igniteApplied = false;
    if(atk.passives.includes('fireSword') && !res.dodged && Math.random() < GC.PASSIVES.fireSword.igniteChance){
      igniteApplied = debuffTarget.applyIgnite(GC.PASSIVES.fireSword.turns, atk.damage);
    }

    return { type, effect:'damage', value:res.damage, crit,
             dodged:res.dodged, blocked:res.blocked,
             counter:res.counter, counterDamage:res.counterDamage,
             vampHeal, shielded:res.shielded,
             plagueApplied, igniteApplied, debuffReflected: reflectedHit && (plagueApplied || igniteApplied),
             plagueStacks: debuffTarget.plagueStacks, igniteStacks: debuffTarget.igniteStacks, igniteDamage: debuffTarget.igniteDamage,
             revived: def._revived, reflected: res.reflected, lastStand: def._lastStandUsed };
  }
}

/* ═══════════════════════════════════════════════════
   MODULE: SkillExecutor
═══════════════════════════════════════════════════ */
class SkillExecutor {
  constructor(resolver){ this.resolver = resolver; }
  execute(skillId, caster, target, board){
    const sk = GC.SKILLS[skillId];
    if(!sk || !caster.canUseSkill(skillId, target)) return null;
    if(skillId === 'mirrorForm' && caster.mimicActive){
      caster.leaveMimic();
      return { action:'MIRROR_FORM', reverted:true, formName: GC.CLASSES[caster.classId]?.name || caster.name };
    }
    if(!sk.aura){
      caster.mana -= sk.manaCost;
      caster.startSkillCooldown(skillId);
    }

    const result = this._cast(sk, caster, target, board);
    if(!result) return null;
    result.karma = this._karmaRetaliation(sk, caster, target);
    return result;
  }

  _karmaRetaliation(sk, caster, target){
    if(!target || !(target.karmaTurns > 0) || !caster || caster === target) return null;
    if(!sk?.offensive || sk.aura || !(sk.manaCost > 0)) return null;
    const res = caster.receiveDamage(sk.manaCost, target);
    target.totalDmgDealt += res.damage || 0;
    return { damage: res.damage || 0, manaCost: sk.manaCost, dodged: !!res.dodged, blocked: !!res.blocked, reflected: res.reflected || 0, shielded: res.shielded || 0 };
  }

  _cast(sk, caster, target, board){
    switch(sk.action){

      case 'MIRROR_FORM': {
        caster.enterMimic(target);
        return { action:'MIRROR_FORM', reverted:false, formName: GC.CLASSES[target.classId]?.name || target.name };
      }

      case 'POSSESS': {
        if(target?.angelActive) return { action:'POSSESS', turns:0, blocked:true };
        caster.possessTurns = sk.params.turns;
        return { action:'POSSESS', turns: caster.possessTurns };
      }

      case 'TAKE_SOUL': {
        const lost = Math.max(0, target.hp);
        target.hp = 0;
        target.isAlive = false;
        target._revived = false;
        target._lastStandUsed = false;
        target._undyingPhase = null;
        caster.totalDmgDealt += lost;
        return { action:'TAKE_SOUL', damage: lost };
      }

      case 'BURN_TYPE': {
        const { gemType, damagePerGem } = sk.params;
        const gems = [];
        for(let r=0;r<board.size;r++) for(let c=0;c<board.size;c++)
          if(board.grid[r][c]?.type === gemType) gems.push({r,c});
        if(!gems.length) return { action:'BURN_TYPE', gemType, count:0, damage:0, dodged:false, fallen:new Set() };

        const dmgMult = caster.damage > 0 ? caster.getCombatDamage() / caster.damage : 1;
        const totalRaw = Math.round(gems.length * damagePerGem * dmgMult);
        const res      = target.receiveDamage(totalRaw, caster);
        caster.totalDmgDealt += res.damage;

        for(const {r,c} of gems) board.grid[r][c] = null;
        const fallen = board.applyGravity();
        return { action:'BURN_TYPE', gemType, count:gems.length, damage:res.damage, dodged:res.dodged, fallen, reflected:res.reflected };
      }

      case 'DRAIN_HP': {
        const drain  = Math.round(target.hp * sk.params.drainRatio);
        target.hp    = Math.max(0, target.hp - drain);
        if(target.hp === 0) target.isAlive = false;
        caster.totalDmgDealt += drain;
        const healed = caster.heal(drain);
        return { action:'DRAIN_HP', damage:drain, healed };
      }

      case 'LIFE_SWAP': {
        const myPct   = caster.hp / caster.maxHp;
        const theirPct = target.hp / target.maxHp;
        caster.hp = Math.max(1, Math.round(theirPct * caster.maxHp));
        target.hp = Math.max(0, Math.round(myPct   * target.maxHp));
        if(target.hp === 0) target.isAlive = false;
        return { action:'LIFE_SWAP', casterHp:caster.hp, targetHp:target.hp };
      }

      case 'HEAL_PERCENT': {
        const intended = Math.round(caster.maxHp * sk.params.percent);
        const { actual, overhealDmg, reflected } = this.resolver.applyHealWithOverheal(caster, target, intended);
        return { action:'HEAL_PERCENT', healed:actual, overhealDmg, reflected };
      }

      case 'STUN': {
        const dest = target.canReflectDebuff(caster) ? caster : target;
        const applied = dest.applyStun(sk.params.turns);
        return { action:'STUN', turns:sk.params.turns, reflected: dest === caster, blocked: !applied };
      }

      case 'BLIND': {
        const dest = target.canReflectDebuff(caster) ? caster : target;
        const applied = dest.applyBlind(sk.params.turns);
        return { action:'BLIND', turns:sk.params.turns, reflected: dest === caster, blocked: !applied };
      }

      case 'GUARD': {
        caster.counterBlockTurns += sk.params.turns;
        return { action:'GUARD', turns:sk.params.turns };
      }

      case 'TOGGLE_AURA': {
        const next = sk.params.aura;
        caster.aura = caster.aura === next ? null : next;
        caster.auraToggledThisTurn = true;
        return { action:'TOGGLE_AURA', aura:caster.aura, requested:next };
      }

      case 'MANA_SHIELD': {
        caster.manaShieldTurns += sk.params.turns;
        return { action:'MANA_SHIELD', turns:sk.params.turns };
      }

      case 'CURSE': {
        const { turns, hpPercent } = sk.params;
        const dest = target.canReflectDebuff(caster) ? caster : target;
        const refreshed = dest.applyCurse(turns, hpPercent);
        return { action:'CURSE', turns, hpPercent, refreshed, reflected: dest === caster, blocked: dest.blocksDebuffs() };
      }

      case 'DAMAGE_REFLECT': {
        caster.reflectTurns += sk.params.turns;
        return { action:'DAMAGE_REFLECT', turns:sk.params.turns };
      }

      case 'KARMA': {
        caster.karmaTurns = sk.params.turns;
        return { action:'KARMA', turns: caster.karmaTurns };
      }

      case 'ANGEL_FORM': {
        caster.enterAngelForm(sk.params.turns, sk.params.mult, sk.params.portrait);
        return {
          action:'ANGEL_FORM',
          turns: caster.angelTurns,
          hp: caster.hp, maxHp: caster.maxHp,
          mana: caster.mana, maxMana: caster.maxMana,
          damage: caster.damage,
        };
      }

      case 'SOUL_DRAIN': {
        const drain = { hp: 0, mana: 0, armor: 0, dodge: 0, crit: 0, damage: 0, maxHp: 0, maxMana: 0 };

        // Drain 10% HP (minimum 1)
        const hpDrain = Math.max(1, Math.floor(target.hp * 0.1));
        if(hpDrain > 0 && target.hp > 0){
          const actualHpDrain = Math.min(target.reduceIncomingDamage(hpDrain), target.hp);
          target.hp -= actualHpDrain;
          caster.hp = Math.min(caster.hp + actualHpDrain, caster.maxHp);
          drain.hp = actualHpDrain;
        }

        // Drain 10% Mana (minimum 1)
        const manaDrain = Math.max(1, Math.floor(target.mana * 0.1));
        if(manaDrain > 0 && target.mana > 0){
          const actualManaDrain = Math.min(manaDrain, target.mana);
          target.mana -= actualManaDrain;
          caster.mana = Math.min(caster.mana + actualManaDrain, caster.maxMana);
          drain.mana = actualManaDrain;
        }

        // FIX: Drain 10% Armor — simply REMOVE it from target, do NOT transfer to caster
        // (transferring created runaway armor accumulation, causing warlock to always take 1 damage)
        const totalArmor = target.tempArmor + target.baseArmor;
        const armorDrain = Math.max(1, Math.floor(totalArmor * 0.1));
        if(armorDrain > 0 && totalArmor > 0){
          const actualArmorDrain = Math.min(armorDrain, totalArmor);
          const takeFromTemp = Math.min(target.tempArmor, actualArmorDrain);
          const takeFromBase = actualArmorDrain - takeFromTemp;
          target.tempArmor -= takeFromTemp;
          target.baseArmor = Math.max(0, target.baseArmor - takeFromBase);
          drain.armor = actualArmorDrain;
          // NOTE: armor is destroyed, not transferred — prevents warlock from becoming unkillable
        }

        // Steal dodge chance (minimum 0.01 = 1%)
        if(target.dodgeChance > 0){
          const dodgeSteal = Math.max(0.01, Math.floor(target.dodgeChance * 0.1 * 100) / 100);
          if(dodgeSteal > 0){
            drain.dodge = dodgeSteal;
            target.dodgeChance = Math.max(0, target.dodgeChance - dodgeSteal);
            caster.dodgeChance = Math.min(0.5, caster.dodgeChance + dodgeSteal);
          }
        }

        // Steal crit chance (minimum 0.01 = 1%)
        if(target.critChance > 0){
          const critSteal = Math.max(0.01, Math.floor(target.critChance * 0.1 * 100) / 100);
          if(critSteal > 0){
            drain.crit = critSteal;
            target.critChance = Math.max(0, target.critChance - critSteal);
            caster.critChance = Math.min(0.8, caster.critChance + critSteal);
          }
        }

        // Drain damage (minimum 1)
        const damageSteal = Math.max(1, Math.floor(target.damage * 0.1));
        if(damageSteal > 0 && target.damage > 0){
          drain.damage = damageSteal;
          target.damage = Math.max(1, target.damage - damageSteal);
          caster.damage += damageSteal;
        }

        // Drain max HP (minimum 1)
        const maxHpSteal = Math.max(1, Math.floor(target.maxHp * 0.1));
        if(maxHpSteal > 0 && target.maxHp > 50){
          drain.maxHp = maxHpSteal;
          target.maxHp = Math.max(50, target.maxHp - maxHpSteal);
          caster.maxHp += maxHpSteal;
          caster.hp = Math.min(caster.hp + maxHpSteal, caster.maxHp);
        }

        // Drain max Mana (minimum 1)
        const maxManaSteal = Math.max(1, Math.floor(target.maxMana * 0.1));
        if(maxManaSteal > 0 && target.maxMana > 30){
          drain.maxMana = maxManaSteal;
          target.maxMana = Math.max(30, target.maxMana - maxManaSteal);
          caster.maxMana += maxManaSteal;
        }

        return { action:'SOUL_DRAIN', drain };
      }

      case 'EXPLODE_RANDOM': {
        const byType = {};
        for(let r=0;r<board.size;r++) for(let c=0;c<board.size;c++){
          const g = board.grid[r][c];
          if(g) (byType[g.type] ??= []).push({r,c});
        }
        const types = Object.keys(byType);
        if(!types.length) return null;
        const gemType = types[Math.floor(Math.random() * types.length)];
        const gems    = byType[gemType];
        const matches  = [{ type: gemType, gems }];
        const results  = this.resolver.resolve(matches, caster, target, 1);
        for(const {r,c} of gems) board.grid[r][c] = null;
        const fallen = board.applyGravity();
        return { action:'EXPLODE_RANDOM', gemType, count:gems.length, results, fallen };
      }

      case 'ARMAGEDDON': {
        const byType = {};
        for(let r=0;r<board.size;r++) for(let c=0;c<board.size;c++){
          const g = board.grid[r][c];
          if(g) (byType[g.type] ??= []).push({r,c});
        }
        const matches   = Object.entries(byType).map(([type,gems])=>({ type, gems }));
        const totalCount = matches.reduce((s,m)=>s+m.gems.length, 0);
        const results   = this.resolver.resolve(matches, caster, target, 1);
        for(let r=0;r<board.size;r++) for(let c=0;c<board.size;c++) board.grid[r][c] = null;
        const fallen = board.applyGravity();
        return { action:'ARMAGEDDON', count:totalCount, results, fallen };
      }

      case 'CONVERT_HEAL_TO_SWORD': {
        let converted = 0;
        for(let r=0;r<board.size;r++) for(let c=0;c<board.size;c++){
          if(board.grid[r][c]?.type === 'potion'){
            board.grid[r][c] = new Gem('sword');
            converted++;
          }
        }
        return { action:'CONVERT_HEAL_TO_SWORD', converted };
      }
    }
    return null;
  }
}

/* ═══════════════════════════════════════════════════
   MODULE: GemBoard
═══════════════════════════════════════════════════ */
class GemBoard {
  constructor(size=GC.BOARD_SIZE){ this.size=size; this.grid=[]; this._init(); }

  _init(){
    const S = this.size;
    this.grid = Array.from({length:S}, ()=>Array(S).fill(null));
    for(let r=0;r<S;r++){
      for(let c=0;c<S;c++){
        const forbidden = new Set();
        if(c >= 2 && this.grid[r][c-1]?.type === this.grid[r][c-2]?.type)
          forbidden.add(this.grid[r][c-1].type);
        if(r >= 2 && this.grid[r-1][c]?.type === this.grid[r-2][c]?.type)
          forbidden.add(this.grid[r-1][c].type);

        const allowed = GEM_TYPES.filter(t => !forbidden.has(t));
        const type    = allowed[Math.floor(Math.random() * allowed.length)];
        this.grid[r][c] = new Gem(type);
      }
    }
  }

  findMatches(){ return this.matchScan(this._types()); }

  matchScan(grid){
    const S=this.size, matches=[];
    for(let r=0;r<S;r++) for(let c=0;c<S;){
      const t=grid[r][c]; if(!t){c++;continue;}
      let l=1; while(c+l<S && grid[r][c+l]===t) l++;
      if(l>=3) matches.push({type:t, gems:Array.from({length:l},(_,i)=>({r,c:c+i}))});
      c+=l;
    }
    for(let c=0;c<S;c++) for(let r=0;r<S;){
      const t=grid[r][c]; if(!t){r++;continue;}
      let l=1; while(r+l<S && grid[r+l][c]===t) l++;
      if(l>=3) matches.push({type:t, gems:Array.from({length:l},(_,i)=>({r:r+i,c}))});
      r+=l;
    }
    return matches;
  }

  swap(r1,c1,r2,c2){ [this.grid[r1][c1],this.grid[r2][c2]]=[this.grid[r2][c2],this.grid[r1][c1]]; }

  canSwap(r1,c1,r2,c2){
    this.swap(r1,c1,r2,c2);
    const ok = this.findMatches().length > 0;
    this.swap(r1,c1,r2,c2);
    return ok;
  }

  trySwap(r1,c1,r2,c2){
    this.swap(r1,c1,r2,c2);
    if(this.findMatches().length === 0){ this.swap(r1,c1,r2,c2); return false; }
    return true;
  }

  removeMatches(matches){
    const cells = new Set(matches.flatMap(m=>m.gems.map(g=>`${g.r},${g.c}`)));
    for(const k of cells){
      const [r,c] = k.split(',').map(Number);
      this.grid[r][c] = null;
    }
  }

  applyGravity(){
    const S=this.size, moved=new Set();
    for(let c=0;c<S;c++){
      let wr=S-1;
      for(let r=S-1;r>=0;r--){
        if(this.grid[r][c]){
          if(wr!==r){ moved.add(`${wr},${c}`); this.grid[wr][c]=this.grid[r][c]; this.grid[r][c]=null; }
          wr--;
        }
      }
      for(let r=wr;r>=0;r--){
        const forbidden = new Set();
        if(r+2 < S && this.grid[r+1][c]?.type === this.grid[r+2][c]?.type && this.grid[r+1][c])
          forbidden.add(this.grid[r+1][c].type);
        if(c >= 2 && this.grid[r][c-1]?.type === this.grid[r][c-2]?.type && this.grid[r][c-1])
          forbidden.add(this.grid[r][c-1].type);

        const allowed = GEM_TYPES.filter(t => !forbidden.has(t));
        const type    = allowed[Math.floor(Math.random() * allowed.length)];
        this.grid[r][c] = new Gem(type);
        moved.add(`${r},${c}`);
      }
    }
    return moved;
  }

  hasValidMoves(){
    const S=this.size;
    for(let r=0;r<S;r++) for(let c=0;c<S;c++){
      if(c<S-1 && this.canSwap(r,c,r,c+1)) return true;
      if(r<S-1 && this.canSwap(r,c,r+1,c)) return true;
    }
    return false;
  }

  shuffle(){ this._init(); }
  _types(){ return this.grid.map(row=>row.map(g=>g?g.type:null)); }
}

/* ═══════════════════════════════════════════════════
   MODULE: UIRenderer
═══════════════════════════════════════════════════ */
class UIRenderer {
  constructor(game){ this.game=game; this.selected=null; }

  renderCharSelect(){
    const container = document.getElementById('cs-cards');
    container.innerHTML = '';
    for(const [classId, cls] of Object.entries(GC.CLASSES)){
      const card = document.createElement('div');
      card.className = 'cs-card';
      card.dataset.class = classId;

      const passiveHtml = cls.passives.map(pid=>{
        const p = GC.PASSIVES[pid];
        if(!p) return '';
        return `<div class="cs-passive" data-tip-name="${escapeHtml(p.name)}" data-tip-desc="${escapeHtml(p.desc)}"><div class="cs-skill-icon">${p.icon}</div><div class="cs-skill-info"><div class="cs-skill-title-row"><b>${p.name}</b></div><div class="cs-skill-desc">${p.desc}</div></div></div>`;
      }).join('');

      const activeHtml = cls.actives.map(sid=>{
        const sk = GC.SKILLS[sid];
        if(!sk) return '';
        const parts = sk.name.split(' ');
        const icon  = sk.selectIcon || (parts.length > 1 ? parts[0] : '✨');
        const name  = parts.length > 1 ? parts.slice(1).join(' ') : sk.name;
        return `<div class="cs-active${sk.aura ? ' cs-aura' : ''}" data-tip-name="${escapeHtml(name)}" data-tip-desc="${escapeHtml(sk.desc)}" data-tip-meta="${sk.aura ? 'Аура' : `💙${sk.manaCost}`}"><div class="cs-skill-icon">${icon}</div><div class="cs-skill-info"><div class="cs-skill-title-row"><b>${name}</b><span class="cs-mana-cost">${sk.aura ? 'Аура' : `💙${sk.manaCost}`}</span></div><div class="cs-skill-desc">${sk.desc}</div></div></div>`;
      }).join('');

      card.innerHTML = `
        <div class="cs-left">
          <div class="cs-portrait"><img src="${cls.portrait}" alt="${cls.name}" draggable="false"><div class="cs-name">${cls.name}</div></div>
          <div class="cs-stats">
            <span>❤️ <b>${cls.stats.maxHp ?? GC.BASE_STATS.maxHp}</b></span>
            <span>⚔️ <b>${cls.stats.damage ?? GC.BASE_STATS.damage}</b></span>
            <span>💙 <b>${cls.stats.maxMana ?? GC.BASE_STATS.maxMana}</b></span>
          </div>
        </div>
        <div class="cs-right">
          <div class="cs-desc">${cls.desc}</div>
          <div class="cs-section">
            <div class="cs-section-title">Пассивные скиллы</div>
            ${passiveHtml}
          </div>
          <div class="cs-section">
            <div class="cs-section-title">Активные скиллы</div>
            ${activeHtml}
          </div>
        </div>`;

      card.addEventListener('click', (e)=>{
        if(window.matchMedia('(max-width: 920px)').matches && e.target.closest('.cs-passive, .cs-active')) return;
        this._selectClass(classId);
      });
      container.appendChild(card);
    }
    if(this.game.mode !== 'online'){
      const dice = document.createElement('button');
      dice.type = 'button';
      dice.className = 'cs-card cs-random';
      dice.innerHTML = `
        <div class="cs-random-icon" aria-hidden="true">🎲</div>
        <div class="cs-random-name">Случайный</div>
        <div class="cs-random-desc">Нажми кость — бой сразу начнётся со случайным героем и противником</div>`;
      dice.addEventListener('click', ()=>this.game.startRandomBattle());
      container.appendChild(dice);
    }
    this.game._refreshTestSelectUI();
    this._bindCharSelectTips();
  }

  _bindCharSelectTips(){
    if(this._csTipsBound) return;
    this._csTipsBound = true;
    const tip = document.getElementById('cs-tip');
    let timer = null;
    let hold = false;
    const hide = () => {
      clearTimeout(timer);
      timer = null;
      hold = false;
      if(tip) tip.hidden = true;
    };
    const show = (skill) => {
      if(!tip || !skill) return;
      const name = skill.dataset.tipName || '';
      const desc = skill.dataset.tipDesc || '';
      const meta = skill.dataset.tipMeta || '';
      tip.innerHTML = `<b>${escapeHtml(name)}</b>${meta ? `<span>${escapeHtml(meta)}</span>` : ''}<p>${escapeHtml(desc)}</p>`;
      tip.hidden = false;
      const rect = skill.getBoundingClientRect();
      const tipW = Math.min(240, window.innerWidth - 16);
      tip.style.width = `${tipW}px`;
      let left = rect.left + rect.width / 2 - tipW / 2;
      left = Math.max(8, Math.min(left, window.innerWidth - tipW - 8));
      let top = rect.top - tip.offsetHeight - 8;
      if(top < 8) top = Math.min(window.innerHeight - tip.offsetHeight - 8, rect.bottom + 8);
      tip.style.left = `${Math.round(left)}px`;
      tip.style.top = `${Math.round(top)}px`;
    };
    document.addEventListener('pointerdown', (e) => {
      const select = document.getElementById('char-select');
      if(!select || select.style.display === 'none') return;
      if(!window.matchMedia('(max-width: 920px)').matches) return;
      const skill = e.target.closest('.cs-passive, .cs-active');
      if(!skill) { hide(); return; }
      hold = false;
      clearTimeout(timer);
      timer = setTimeout(() => {
        hold = true;
        show(skill);
      }, 280);
    });
    document.addEventListener('pointerup', (e) => {
      if(!window.matchMedia('(max-width: 920px)').matches){ hide(); return; }
      const skill = e.target.closest?.('.cs-passive, .cs-active');
      clearTimeout(timer);
      timer = null;
      if(hold){
        hold = false;
        hide();
        return;
      }
      if(skill) show(skill);
    });
    document.addEventListener('pointercancel', hide);
    document.getElementById('char-select')?.addEventListener('scroll', hide);
  }

  _selectClass(classId){
    if(this.game.mode !== 'online'){
      this.game._handleTestClassClick(classId);
      return;
    }
    document.querySelectorAll('.cs-card').forEach(c=>c.classList.remove('selected'));
    const card = document.querySelector(`.cs-card[data-class="${classId}"]`);
    if(card) card.classList.add('selected');
    this.game._selectedClass = classId;
    this.game.startBattle();
  }

  render(){
    this.renderPanel('player', this.game.player);
    this.renderPanel('ai',     this.game.ai);
    this.renderBoard();
    this.updateTurnUI();
  }

  renderPanel(side, char){
    const el = document.getElementById(`${side}-panel`);
    if(!el) return;

    const cls = GC.CLASSES[char.classId] || {};
    el.querySelector('.char-portrait').innerHTML   = char.portrait ? `<img src="${char.portrait}" alt="${char.name}" draggable="false">` : '';
    el.querySelector('.char-name').textContent       = char.name;
    el.querySelector('.char-class-label').textContent= char.angelActive
      ? 'Облик: Ангел'
      : char.mimicActive
        ? `Облик: ${GC.CLASSES[char.mimicClassId]?.name || cls.name || ''}`
        : (cls.name || '');
    el.classList.toggle('is-mimic', !!char.mimicActive);
    el.classList.toggle('is-angel', !!char.angelActive);

    const displayHp = char._undyingPhase === 'dying' ? 0 : char.hp;
    el.querySelector('.hp-text').textContent    = `${displayHp}/${char.maxHp}`;
    el.querySelector('.mana-text').textContent  = `${char.mana}/${char.maxMana}`;
    el.querySelector('.hp-fill').style.width    = `${Math.max(0,displayHp/char.maxHp*100)}%`;
    el.querySelector('.mana-fill').style.width  = `${Math.max(0,char.mana/char.maxMana*100)}%`;

    const dmgEl = el.querySelector('.stat-dmg');
    const rageBonus = char.getRageBonus();
    const combatDmg = char.getCombatDamage();
    dmgEl.textContent = rageBonus > 0 ? `${combatDmg} (+${rageBonus})` : `${combatDmg}`;
    dmgEl.classList.toggle('boosted', rageBonus > 0);
    dmgEl.title = rageBonus > 0
      ? `База ${char.damage} + ярость ${rageBonus}`
      : `Урон ${char.damage}`;
    el.querySelector('.stat-crit').textContent  = `${Math.round(char.critChance*100)}%`;
    const foe = side === 'player' ? this.game.ai : this.game.player;
    const dodgePct = foe?.blindTurns > 0 ? 100 : Math.round(char.dodgeChance*100);
    el.querySelector('.stat-dodge').textContent = `${dodgePct}%`;
    el.querySelector('.stat-regen').textContent = char.angelActive
      ? `${Math.round(char.maxHp * 0.15)}`
      : char.regen;

    el.querySelector('.armor-val').textContent = char.armor;
    this.game._syncBattleDock();

    const passRow = document.getElementById(`${side}-passives`);
    if(passRow){
      const angelPassives = char.angelActive ? [
        { icon:'✨', name:'Чистота', desc:'Дебафы и доты не накладываются.' },
        { icon:'💚', name:'Свет регенерации', desc:'В начале своего хода восстанавливает 15% HP.' },
        { icon:'🛡️', name:'Божественная защита', desc:'Весь получаемый урон уменьшается на 30%.' },
      ] : [];
      passRow.innerHTML = char.passives.map(pid=>{
        const p = GC.PASSIVES[pid];
        if(!p) return '';
        const left = char.getPassiveCooldown(pid);
        const leftHtml = left > 0 ? `<span class="passive-cd">${left}</span>` : '';
        return `<div class="passive-chip">${p.icon}${leftHtml}${battleTipHtml(p.name, p.desc, p.cooldown ?? 0)}</div>`;
      }).join('') + angelPassives.map(p =>
        `<div class="passive-chip">${p.icon}${battleTipHtml(p.name, p.desc, 0)}</div>`
      ).join('');
    }

    const stunEl = document.getElementById(`${side}-stun`);
    if(stunEl){ stunEl.style.display = char.stunTurns > 0 ? 'flex' : 'none'; stunEl.innerHTML = statusBadgeHtml('💤', 'Оглушён', char.stunTurns, 0, 'Персонаж пропускает ход.'); }

    const blindEl = document.getElementById(`${side}-blind`);
    if(blindEl){
      const hasBlind = char.blindTurns > 0;
      blindEl.style.display = hasBlind ? 'flex' : 'none';
      if(hasBlind) blindEl.innerHTML = statusBadgeHtml('☀️', 'Ослеплён', char.blindTurns, 0, 'Атаки этого персонажа не попадают: противник уклоняется всегда.');
    }

    const guardEl = document.getElementById(`${side}-guard`);
    if(guardEl){ guardEl.style.display = char.counterBlockTurns > 0 ? 'flex' : 'none'; guardEl.innerHTML = statusBadgeHtml('🛡️', 'Оборона', char.counterBlockTurns, 0, 'Блок и контратака срабатывают всегда.'); }

    const offenseEl = document.getElementById(`${side}-offense`);
    if(offenseEl){
      const auraIcon = char.aura === 'attack' ? '⚔️' : char.aura === 'defense' ? '🛡️' : '';
      const auraName = char.aura === 'attack' ? 'Аура атаки' : char.aura === 'defense' ? 'Аура защиты' : '';
      offenseEl.style.display = auraName ? 'flex' : 'none';
      offenseEl.innerHTML = auraName ? statusBadgeHtml(auraIcon, auraName, 0, 0, char.aura === 'attack' ? 'Руны брони наносят урон противнику.' : 'Руны брони дают вдвое больше брони.') : '';
    }

    const shieldEl = document.getElementById(`${side}-manashield`);
    if(shieldEl){ shieldEl.style.display = char.manaShieldTurns > 0 ? 'flex' : 'none'; shieldEl.innerHTML = statusBadgeHtml('🔮', 'Щит маны', char.manaShieldTurns, 0, 'Входящий урон поглощается маной вместо HP.'); }

    const reflectEl = document.getElementById(`${side}-reflect`);
    if(reflectEl){ reflectEl.style.display = char.reflectTurns > 0 ? 'flex' : 'none'; reflectEl.innerHTML = statusBadgeHtml('🪞', 'Отражение', char.reflectTurns, 0, 'Входящий урон и дебафы отражаются обратно.'); }

    const curseEl = document.getElementById(`${side}-curse`);
    if(curseEl){
      const hasCurse = char.curse && char.curse.turns > 0;
      curseEl.style.display = hasCurse ? 'flex' : 'none';
      if(hasCurse) curseEl.innerHTML = statusBadgeHtml('🩻', 'Проклятье', char.curse.turns, 0, 'Каждый ход снимает долю HP.');
    }

    const plagueEl = document.getElementById(`${side}-plague`);
    if(plagueEl){
      const hasPlague = char.plagueStacks > 0 && char.plagueTurns > 0;
      plagueEl.style.display = hasPlague ? 'flex' : 'none';
      if(hasPlague) plagueEl.innerHTML = statusBadgeHtml('🦠', 'Чума', char.plagueTurns, char.plagueStacks, 'Каждый ход снимает HP за каждый стак.');
    }

    const igniteEl = document.getElementById(`${side}-ignite`);
    if(igniteEl){
      const timers = Array.isArray(char.igniteTimers) ? char.igniteTimers : [];
      const hasIgnite = timers.length > 0;
      igniteEl.style.display = hasIgnite ? 'flex' : 'none';
      if(hasIgnite){
        const left = Math.max(...timers);
        igniteEl.innerHTML = statusBadgeHtml('🔥', 'Воспламенение', left, timers.length, 'Каждый стак в конце хода наносит урон огнём.');
      }
    }

    const possessEl = document.getElementById(`${side}-possess`);
    if(possessEl){
      const hasPossess = char.possessTurns > 0;
      possessEl.style.display = hasPossess ? 'flex' : 'none';
      if(hasPossess) possessEl.innerHTML = statusBadgeHtml('😈', 'Одержимость', char.possessTurns, 0, 'Игрок за демона ходит и за этого персонажа.');
    }

    const karmaEl = document.getElementById(`${side}-karma`);
    if(karmaEl){
      const hasKarma = char.karmaTurns > 0;
      karmaEl.style.display = hasKarma ? 'flex' : 'none';
      if(hasKarma) karmaEl.innerHTML = statusBadgeHtml('☯️', 'Карма', char.karmaTurns, 0, 'Атакующий навык с затратой маны наносит противнику урон, равный этой стоимости.');
    }

    const angelEl = document.getElementById(`${side}-angel`);
    if(angelEl){
      const hasAngel = char.angelActive && char.angelTurns > 0;
      angelEl.style.display = hasAngel ? 'flex' : 'none';
      if(hasAngel) angelEl.innerHTML = statusBadgeHtml('👼', 'Ангел', char.angelTurns, 0, 'Навыки паладина недоступны. HP, урон и мана увеличены в 3 раза. Дебафы не действуют, в начале хода +15% HP, входящий урон −30%.');
    }

    if(side === 'player') this._renderPlayerSkills(char);
    else this._renderAiSkillsReadonly(char);
    this._renderAuras(side, char, this.game._humanSide() === side);
  }

  _auraShort(sk){
    return sk.params?.aura === 'defense'
      ? { icon:'🛡️', label:'Защита' }
      : { icon:'⚔️', label:'Атака' };
  }

  _renderPlayerSkills(char){
    const el = document.getElementById('player-skills');
    if(!el) return;
    el.innerHTML = '';
    for(const skillId of char.actives){
      const sk = GC.SKILLS[skillId];
      if(!sk || sk.aura) continue;
      const reverting = skillId === 'mirrorForm' && char.mimicActive;
      const manaCost = reverting ? 0 : sk.manaCost;
      const hasMana = char.mana >= manaCost;
      const skillUsed = this.game._usedSkillsThisTurn.has(skillId) && !reverting;
      const cd = reverting ? 0 : char.getSkillCooldown(skillId);
      const foe = this.game.ai;
      const skillReady = char.canUseSkill(skillId, foe) || reverting;
      const canUse  = skillReady && !skillUsed && this.game._humanSide() === 'player' && !this.game.animating && char.stunTurns === 0 && !this.game.autoBattle && !(skillId === 'possess' && this.game.mode === 'online');
      const label   = reverting ? '🔥 Вернуть облик' : sk.name;
      const parts   = label.split(' ');
      const icon    = parts.length > 1 ? parts[0] : '✨';
      const name    = parts.length > 1 ? parts.slice(1).join(' ') : label;
      const btn     = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-btn${skillReady && !skillUsed ? ' ready' : ' not-ready'}`;
      btn.disabled  = !canUse;
      this._markExecuteSkill(btn, skillId, foe, skillReady, skillUsed);
      btn.innerHTML = `<div class="sk-icon">${icon}</div><span class="sk-cost">💙${manaCost}</span>${cd > 0 ? `<span class="sk-cd">${cd}</span>` : ''}`;
      btn.addEventListener('click', ()=>{ SFX.play('skill'); this.game.useSkill(skillId); });
      const wrap = document.createElement('div');
      wrap.className = 'skill-btn-wrap';
      wrap.innerHTML = battleTipHtml(name, sk.desc, sk.cooldown ?? 0, manaCost);
      wrap.prepend(btn);
      el.appendChild(wrap);
    }
  }

  _renderAiSkillsReadonly(char){
    const el = document.getElementById('ai-skills');
    if(!el) return;
    el.innerHTML = '';
    for(const skillId of char.actives){
      const sk = GC.SKILLS[skillId];
      if(!sk || sk.aura) continue;
      const reverting = skillId === 'mirrorForm' && char.mimicActive;
      const manaCost = reverting ? 0 : sk.manaCost;
      const hasMana = char.mana >= manaCost;
      const cd = reverting ? 0 : char.getSkillCooldown(skillId);
      const interactive = this.game._humanSide() === 'ai';
      const skillUsed = this.game._usedSkillsThisTurn.has(skillId) && !reverting;
      const foe = this.game.player;
      const skillReady = char.canUseSkill(skillId, foe) || reverting;
      const canUse = interactive && skillReady && !skillUsed && !this.game.animating && char.stunTurns === 0 && !this.game.autoBattle && !(skillId === 'possess' && this.game.mode === 'online');
      const label   = reverting ? '🔥 Вернуть облик' : sk.name;
      const parts   = label.split(' ');
      const icon    = parts.length > 1 ? parts[0] : '✨';
      const name    = parts.length > 1 ? parts.slice(1).join(' ') : label;
      const btn     = document.createElement('button');
      btn.type = 'button';
      btn.className = `skill-btn${(interactive ? canUse || (skillReady && !skillUsed) : skillReady) ? ' ready' : ' not-ready'}`;
      btn.disabled  = !canUse;
      this._markExecuteSkill(btn, skillId, foe, skillReady, skillUsed);
      btn.innerHTML = `<div class="sk-icon">${icon}</div><span class="sk-cost">💙${manaCost}</span>${cd > 0 ? `<span class="sk-cd">${cd}</span>` : ''}`;
      if(interactive) btn.addEventListener('click', ()=>{ SFX.play('skill'); this.game.useSkill(skillId); });
      const wrap = document.createElement('div');
      wrap.className = 'skill-btn-wrap';
      wrap.innerHTML = battleTipHtml(name, sk.desc, sk.cooldown ?? 0, manaCost);
      wrap.prepend(btn);
      el.appendChild(wrap);
    }
  }

  _markExecuteSkill(btn, skillId, foe, skillReady, skillUsed){
    if(skillId !== 'takeSoul') return;
    const threshold = GC.SKILLS.takeSoul?.params?.hpThreshold ?? 0.10;
    const hpReady = !!(foe?.isAlive && foe.maxHp > 0 && foe.hp <= foe.maxHp * threshold);
    btn.classList.add('skill-execute');
    btn.classList.toggle('is-locked', !hpReady);
    btn.classList.toggle('is-armed', hpReady && skillReady && !skillUsed);
  }

  _renderAuras(side, char, interactive){
    const el = document.getElementById(`${side}-auras`);
    if(!el) return;
    const auraIds = char.actives.filter(id => GC.SKILLS[id]?.aura);
    if(!auraIds.length){
      el.innerHTML = '';
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const locked = interactive
      ? (char.auraToggledThisTurn || this.game._humanSide() !== side || this.game.animating || char.stunTurns > 0 || this.game.autoBattle)
      : true;
    const canUse = interactive && !locked;
    el.innerHTML = '';

    const title = document.createElement('div');
    title.className = 'aura-title';
    title.textContent = 'Стойки';
    el.appendChild(title);

    const toggle = document.createElement('div');
    toggle.className = `aura-toggle${char.aura ? ` is-${char.aura}` : ''}${locked && interactive ? ' is-locked' : ''}`;
    toggle.setAttribute('role', 'group');
    toggle.setAttribute('aria-label', 'Стойки');

    const thumb = document.createElement('div');
    thumb.className = 'aura-toggle-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    toggle.appendChild(thumb);

    for(const skillId of auraIds){
      const sk = GC.SKILLS[skillId];
      const on = char.aura === sk.params.aura;
      const { icon, label } = this._auraShort(sk);
      const parts = sk.name.split(' ');
      const name  = parts.length > 1 ? parts.slice(1).join(' ') : sk.name;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `aura-side aura-${sk.params.aura}${on ? ' is-on' : ''}`;
      btn.disabled = !canUse;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.innerHTML = `<span class="aura-side-icon">${icon}</span><span class="aura-side-label">${label}</span>`;
      if(interactive){
        btn.addEventListener('click', ()=>{ SFX.play('skill'); this.game.useSkill(skillId); });
      }
      const wrap = document.createElement('div');
      wrap.className = 'aura-side-wrap';
      wrap.innerHTML = battleTipHtml(name, sk.desc, sk.cooldown ?? 0, sk.manaCost ?? 0);
      wrap.prepend(btn);
      toggle.appendChild(wrap);
    }
    el.appendChild(toggle);
  }

  renderBoard(movedCells=null){
    const boardEl = document.getElementById('gem-board');
    if(!boardEl) return;
    boardEl.innerHTML = '';
    const canClick = !!this.game._humanSide() && !this.game.animating && !this.game.autoBattle;
    for(let r=0;r<GC.BOARD_SIZE;r++){
      for(let c=0;c<GC.BOARD_SIZE;c++){
        const gem   = this.game.board.grid[r][c];
        const cell  = document.createElement('div');
        const isSel = this.selected && this.selected.r===r && this.selected.c===c;
        const isNew = movedCells && movedCells.has(`${r},${c}`);
        cell.className = `gem-cell ${gem ? GEM_CLASS[gem.type] : ''} ${!canClick?'locked':''} ${isSel?'selected':''} ${isNew?'gem-fall':''}`.trim();
        if(gem) cell.innerHTML = `<img src="${GEM_IMG[gem.type]}" alt="${GEM_EMOJI[gem.type]}" draggable="false">`;
        if(canClick && gem) cell.addEventListener('click', ()=>this._onGemClick(r,c));
        boardEl.appendChild(cell);
      }
    }
  }

  markMatchedCells(matches){
    const boardEl = document.getElementById('gem-board');
    if(!boardEl) return;
    const allCells = boardEl.querySelectorAll('.gem-cell');
    const S = GC.BOARD_SIZE;
    const positions = new Set(matches.flatMap(m=>m.gems.map(g=>g.r*S+g.c)));
    positions.forEach(idx=>{
      const cell = allCells[idx];
      if(cell){ cell.classList.remove('gem-fall'); cell.classList.add('just-matched'); }
    });
  }

  _onGemClick(r,c){
    if(!this.game._humanSide() || this.game.animating || this.game.autoBattle) return;
    if(!this.selected){ this.selected={r,c}; this.renderBoard(); SFX.play('click'); return; }
    const {r:r1,c:c1} = this.selected;
    const adj = (Math.abs(r-r1)===1 && c===c1) || (r===r1 && Math.abs(c-c1)===1);
    this.selected = null;
    SFX.play('click');
    if(adj) this.game.playerMove(r1,c1,r,c);
    else  { this.selected={r,c}; this.renderBoard(); }
  }

  updateTurnUI(){
    const line = document.getElementById('turn-line');
    this._syncAutoBattleBtn();
    this._syncTurnHighlight();
    if(line){
      const survival = this.game.mode === 'survival' && this.game._survivalQueue
        ? ` · ${this.game._survivalIndex + 1}/${this.game._survivalQueue.length}`
        : '';
      line.textContent = `Ход ${this.game.turnCount+1}${survival}`;
    }
  }

  _syncTurnHighlight(){
    const playerPanel = document.getElementById('player-panel');
    const aiPanel     = document.getElementById('ai-panel');
    if(!playerPanel || !aiPanel) return;
    const gameOver = !this.game.player?.isAlive || !this.game.ai?.isAlive;
    const playerActive = !gameOver && !!this.game.playerTurn;
    const aiActive     = !gameOver && !this.game.playerTurn;
    playerPanel.classList.toggle('is-active-turn', playerActive);
    aiPanel.classList.toggle('is-active-turn', aiActive);
    playerPanel.setAttribute('aria-current', playerActive ? 'true' : 'false');
    aiPanel.setAttribute('aria-current', aiActive ? 'true' : 'false');
  }

  log(msg, type='info'){
    const el = document.getElementById('battle-log');
    if(!el) return;
    const entry = document.createElement('div');
    entry.className = `log-entry l-${type}`;
    entry.textContent = msg;
    el.insertBefore(entry, el.firstChild);
    while(el.children.length > 40) el.removeChild(el.lastChild);
    el.scrollTop = 0;
  }

  float(text, side, type){
    const panel = document.getElementById(`${side}-panel`);
    if(!panel) return;
    const el = document.createElement('div');
    el.className = `float-text ft-${type}`;
    el.textContent = text;
    panel.appendChild(el);
    setTimeout(()=>el.remove(), GC.FLOAT_TEXT_MS + 200);
    if(type === 'damage' || type === 'crit' || type === 'block') this.flashPortrait(side, 'hurt');
    if(type === 'heal'){
      const healed = Number((String(text).match(/\+(\d+)/) || [])[1] || 0);
      if(healed > 0) this.flashPortrait(side, 'heal');
    }
  }

  flashPortrait(side, kind){
    const portrait = document.querySelector(`#${side}-panel .char-portrait`);
    if(!portrait) return;
    portrait.classList.remove('is-hurt', 'is-healed');
    void portrait.offsetWidth;
    portrait.classList.add(kind === 'heal' ? 'is-healed' : 'is-hurt');
    clearTimeout(portrait._flashTimer);
    portrait._flashTimer = setTimeout(()=>portrait.classList.remove('is-hurt', 'is-healed'), 600);
  }

  showGameOver(playerWon, turns, survival=null){
    document.getElementById('go-icon').textContent  = playerWon ? '🏆' : '💀';
    document.getElementById('go-title').textContent = playerWon ? 'Победа!'  : 'Поражение!';
    document.getElementById('go-sub').textContent   = survival?.sub
      || (playerWon ? 'Враг повержен!' : 'Герой пал в бою…');
    document.getElementById('go-turns').textContent = turns;
    const actions = document.getElementById('go-actions');
    if(actions){
      actions.innerHTML = survival?.next
        ? `<button type="button" class="btn-primary btn-continue" onclick="game.continueSurvival()">Следующий противник</button>
           <button type="button" class="btn-primary btn-restart" onclick="game.exitToMenu()">🔄 В меню</button>`
        : `<button class="btn-primary btn-restart" onclick="game.exitToMenu()">🔄 В меню</button>`;
    }
    
    // Copy battle log to game over modal
    const battleLogEl = document.getElementById('battle-log');
    const goLogEl = document.getElementById('go-log');
    if(battleLogEl && goLogEl){
      goLogEl.innerHTML = battleLogEl.innerHTML;
    }
    
    document.getElementById('gameover-modal').style.display = 'flex';
  }
  hideGameOver(){ document.getElementById('gameover-modal').style.display='none'; }

  _syncAutoBattleBtn(){
    const btn = document.getElementById('auto-battle-btn');
    if(!btn) return;
    const online = this.game.mode === 'online';
    btn.hidden = online;
    btn.classList.toggle('active', !!this.game.autoBattle);
    btn.textContent = this.game.autoBattle ? '⏩ Автобой: вкл' : '⏩ Автобой';
  }
}

/* ═══════════════════════════════════════════════════
   MODULE: Game  (main controller)
═══════════════════════════════════════════════════ */
class Game {
  constructor(){
    this.bus             = new EventBus();
    this._selectedClass  = null;
    this.resolver        = new EffectResolver();
    this.executor        = new SkillExecutor(this.resolver);
    this.renderer        = new UIRenderer(this);
    this.playerTurn      = true;
    this.animating       = false;
    this.turnCount       = 0;
    this.mode            = 'ai';
    this.myRole          = null;
    this.mp              = null;
    this._selectedEnemyClass = null;
    this._testPhase        = 'player';
    this._pendingHostClass = null;
    this._guestClassId     = null;
    this._usedSkillsThisTurn = new Set();
    this._deathTimeout     = null;
    this._undyingTimeout   = null;
    this._undyingPlaying   = false;
    this._bindCardFlip();
    this._bindFullscreen();
    this._undyingDoneQueue = [];
    this._hellPresenceKey  = null;
    this.autoBattle        = false;
    this._autoTurnTimer    = null;
    this._battleEnded      = false;
    this._resetSurvivalRun();

    this._showModeSelect();
  }

  _showModeSelect(){
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this._resetSurvivalRun();
    this._leaveBattleView();
    document.getElementById('mode-select').style.display        = 'flex';
    document.getElementById('char-select').style.display        = 'none';
    document.getElementById('app').style.display                = 'none';
    document.getElementById('matchmaking-overlay').style.display= 'none';
    this._refreshTestSelectUI();
    this._renderAchievements();
  }

  _resetSurvivalRun(){
    this._survivalQueue = null;
    this._survivalIndex = 0;
    this._survivalCleared = 0;
    this._survivalCarry = null;
    this._survivalRunOver = false;
    this._survivalFightSettled = false;
  }

  _survivalBestKey(){ return 'gemBattleSurvivalBest'; }
  _survivalHeroesKey(){ return 'gemBattleSurvivalHeroes'; }

  _readSurvivalBest(){
    try{
      const raw = localStorage.getItem(this._survivalBestKey());
      return raw ? JSON.parse(raw) : null;
    }catch(e){
      return null;
    }
  }

  _readSurvivalHeroes(){
    let heroes = {};
    try{
      const raw = localStorage.getItem(this._survivalHeroesKey());
      const parsed = raw ? JSON.parse(raw) : null;
      if(parsed && typeof parsed === 'object') heroes = parsed;
    }catch(e){}
    const best = this._readSurvivalBest();
    if(best?.classId && heroes[best.classId] == null){
      heroes[best.classId] = { cleared: Number(best.cleared) || 0, total: Number(best.total) || 0 };
    }
    return heroes;
  }

  _recordSurvivalBest(cleared, total, classId){
    this._recordSurvivalHero(cleared, total, classId);
    const prev = this._readSurvivalBest();
    if(prev && Number(prev.cleared) > cleared) return prev;
    if(prev && Number(prev.cleared) === cleared) return prev;
    const best = {
      cleared,
      total,
      classId,
      className: GC.CLASSES[classId]?.name || classId,
    };
    try{ localStorage.setItem(this._survivalBestKey(), JSON.stringify(best)); }catch(e){}
    return best;
  }

  _recordSurvivalHero(cleared, total, classId){
    if(!classId) return;
    const heroes = this._readSurvivalHeroes();
    const prev = heroes[classId];
    if(prev && Number(prev.cleared) > cleared) return;
    heroes[classId] = { cleared, total };
    try{ localStorage.setItem(this._survivalHeroesKey(), JSON.stringify(heroes)); }catch(e){}
  }

  _renderAchievements(){
    const el = document.getElementById('survival-best');
    const list = document.getElementById('survival-heroes');
    const best = this._readSurvivalBest();
    if(el){
      el.textContent = best
        ? `Лучшее выживание: ${best.cleared}/${best.total} · ${best.className}`
        : 'Выживание: пока нет результата';
    }
    if(!list) return;
    const heroes = this._readSurvivalHeroes();
    const total = Math.max(0, Object.keys(GC.CLASSES).length - 1);
    list.innerHTML = Object.keys(GC.CLASSES).map(id => {
      const cfg = GC.CLASSES[id];
      const rec = heroes[id];
      const score = rec ? `${rec.cleared}/${rec.total || total}` : '—';
      const done = rec && Number(rec.cleared) >= Number(rec.total || total) && Number(rec.total || total) > 0;
      return `<li class="survival-hero${done ? ' is-complete' : ''}">
        <img src="${cfg.portrait}" alt="" draggable="false">
        <span class="survival-hero-name">${cfg.name}</span>
        <span class="survival-hero-score">${score}</span>
      </li>`;
    }).join('');
  }

  _setCharSelectCopy(_subText, badgeText){
    const badge = document.getElementById('cs-mode-badge');
    if(badge) badge.textContent = badgeText;
  }

  startVsAI(){
    this.mode   = 'ai';
    this.autoBattle = false;
    this.myRole = null;
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    if(this.mp){ this.mp.close(); this.mp = null; }
    document.getElementById('mode-select').style.display = 'none';
    document.getElementById('char-select').style.display = 'flex';
    const btn   = document.getElementById('cs-start-btn');
    this._setCharSelectCopy('Сначала выбери героя, потом противника', '1 vs 1');
    if(btn)   btn.textContent   = '⚔️ В бой!';
    this.renderer.renderCharSelect();
    this._refreshTestSelectUI();
  }

  startSurvival(){
    this.mode = 'survival';
    this.autoBattle = false;
    this.myRole = null;
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this._resetSurvivalRun();
    if(this.mp){ this.mp.close(); this.mp = null; }
    document.getElementById('mode-select').style.display = 'none';
    document.getElementById('char-select').style.display = 'flex';
    this._setCharSelectCopy('Выбери героя для выживания', 'Выживание');
    this.renderer.renderCharSelect();
    this._refreshTestSelectUI();
  }

  startTest(){
    this.startVsAI();
  }

  startRandomBattle(){
    const ids = Object.keys(GC.CLASSES);
    if(!ids.length) return;
    if(this.mode === 'online'){
      this._selectedClass = ids[Math.floor(Math.random() * ids.length)];
      this.startBattle();
      return;
    }
    this._selectedClass = ids[Math.floor(Math.random() * ids.length)];
    if(this.mode === 'survival'){
      this.startBattle();
      return;
    }
    this._selectedEnemyClass = ids[Math.floor(Math.random() * ids.length)];
    this.startBattle();
  }

  _randomClassId(){
    const ids = Object.keys(GC.CLASSES);
    if(!ids.length) return null;
    return ids[Math.floor(Math.random() * ids.length)];
  }

  randomizeHero(){
    if(this.mode === 'online') return;
    const id = this._randomClassId();
    if(!id) return;
    this._selectedClass = id;
    this._testPhase = 'enemy';
    this._refreshTestSelectUI();
  }

  randomizeEnemy(){
    if(this.mode === 'online') return;
    const id = this._randomClassId();
    if(!id) return;
    this._selectedEnemyClass = id;
    if(!this._selectedClass) this._testPhase = 'player';
    else this._testPhase = 'enemy';
    this._refreshTestSelectUI();
  }

  _handleTestClassClick(classId){
    if(this.mode === 'survival'){
      this._selectedClass = this._selectedClass === classId ? null : classId;
      this._selectedEnemyClass = null;
      this._testPhase = 'player';
      this._refreshTestSelectUI();
      return;
    }
    if(this._selectedEnemyClass === classId){
      this._selectedEnemyClass = null;
      this._testPhase = 'enemy';
      this._refreshTestSelectUI();
      return;
    }
    if(this._selectedClass === classId){
      this._selectedClass = null;
      this._selectedEnemyClass = null;
      this._testPhase = 'player';
      this._refreshTestSelectUI();
      return;
    }
    if(this._testPhase === 'player' || !this._selectedClass){
      this._selectedClass = classId;
      this._selectedEnemyClass = null;
      this._testPhase = 'enemy';
    } else {
      this._selectedEnemyClass = classId;
    }
    this._refreshTestSelectUI();
  }

  _resetTestHero(){
    if(this.mode === 'online') return;
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this._refreshTestSelectUI();
  }

  _refreshTestSelectUI(){
    const picks = document.getElementById('cs-test-picks');
    const isLocalPick = this.mode !== 'online' && document.getElementById('char-select')?.style.display !== 'none';
    if(picks) picks.hidden = !isLocalPick;

    document.querySelectorAll('.cs-card').forEach(card=>{
      card.classList.remove('selected', 'picked-hero', 'picked-enemy');
      if(!isLocalPick) return;
      if(card.dataset.class === this._selectedClass) card.classList.add('picked-hero', 'selected');
      if(card.dataset.class === this._selectedEnemyClass) card.classList.add('picked-enemy', 'selected');
    });

    if(!isLocalPick) return;

    const playerName = this._selectedClass ? (GC.CLASSES[this._selectedClass]?.name || this._selectedClass) : 'ещё не выбран';
    const enemyName  = this._selectedEnemyClass ? (GC.CLASSES[this._selectedEnemyClass]?.name || this._selectedEnemyClass) : 'выбери карточку';
    const playerEl = document.getElementById('cs-test-player-name');
    const enemyEl  = document.getElementById('cs-test-enemy-name');
    const startBtn = document.getElementById('cs-test-start-btn');
    const changeBtn= document.getElementById('cs-test-change-hero');
    const enemyPick = document.getElementById('cs-enemy-pick');
    const survival = this.mode === 'survival';
    if(playerEl) playerEl.textContent = playerName;
    if(enemyEl)  enemyEl.textContent  = enemyName;
    if(enemyPick) enemyPick.hidden = survival;
    if(startBtn) startBtn.disabled = survival ? !this._selectedClass : !(this._selectedClass && this._selectedEnemyClass);
    if(changeBtn) changeBtn.hidden = survival || !this._selectedClass;

    if(survival){
      this._setCharSelectCopy('Выбери героя для выживания', 'Выживание');
    } else if(this._testPhase === 'player' || !this._selectedClass){
      this._setCharSelectCopy('Сначала выбери героя, потом противника', '1 vs 1');
    } else if(!this._selectedEnemyClass){
      this._setCharSelectCopy('Теперь выбери противника', '1 vs 1');
    } else {
      this._setCharSelectCopy('Можно сменить выбор и начать бой', '1 vs 1');
    }
  }

  _beginSurvivalRun(){
    const others = Object.keys(GC.CLASSES).filter(id => id !== this._selectedClass);
    for(let i = others.length - 1; i > 0; i--){
      const j = Math.floor(Math.random() * (i + 1));
      [others[i], others[j]] = [others[j], others[i]];
    }
    this._survivalQueue = others;
    this._survivalIndex = 0;
    this._survivalCleared = 0;
    this._survivalCarry = null;
    this._survivalRunOver = false;
    this._survivalFightSettled = false;
  }

  continueSurvival(){
    if(this.mode !== 'survival' || !this._survivalQueue || this._survivalRunOver) return;
    this.renderer.hideGameOver();
    if(this.player?.angelActive) this.player.leaveAngelForm();
    this._survivalCarry = this.player ? {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      mana: this.player.mana,
      maxMana: this.player.maxMana,
      skillCooldowns: { ...(this.player.skillCooldowns || {}) },
      passiveCooldowns: { ...(this.player.passiveCooldowns || {}) },
      damage: this.player.damage,
      critChance: this.player.critChance,
      critPower: this.player.critPower,
      dodgeChance: this.player.dodgeChance,
      blockChance: this.player.blockChance,
      blockPower: this.player.blockPower,
      regen: this.player.regen,
    } : null;
    this.startBattle();
  }

  findOnlineOpponent(){
    this.mode = 'online';
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this._setCharSelectCopy('Выбери своего героя — кликни по карточке', '🌐 Онлайн');
    this._refreshTestSelectUI();
    document.getElementById('mode-select').style.display        = 'none';
    document.getElementById('matchmaking-overlay').style.display= 'flex';
    document.getElementById('mm-status').textContent            = '';
    document.getElementById('mm-code-block').style.display      = 'none';
    const radioCreate = document.querySelector('input[name="mm-action"][value="create"]');
    if(radioCreate) radioCreate.checked = true;
    document.getElementById('mm-join-input').style.display = 'none';
  }

  _startAsHost(){
    if(typeof Multiplayer === 'undefined'){
      alert('multiplayer.js не загружен'); return;
    }
    if(this.mp) this.mp.close();
    this.myRole = 'host';
    this.mp = new Multiplayer();
    const roomId = this.mp.createRoom();

    this.mp.onPeerJoined = ()=>{
      document.getElementById('mm-status').textContent  = '✅ Соперник подключился! Выбирайте героя.';
      document.getElementById('mm-status').style.color  = '#06d6a0';
      setTimeout(()=>{
        document.getElementById('matchmaking-overlay').style.display = 'none';
        document.getElementById('char-select').style.display         = 'flex';
        const badge = document.getElementById('cs-mode-badge');
        const btn   = document.getElementById('cs-start-btn');
        if(badge) badge.textContent = '🌐 Онлайн (хост)';
        if(btn)  { btn.textContent = '🌐 Готов к бою!'; btn.disabled = false; }
        this.renderer.renderCharSelect();
      }, 1000);
    };
    this.mp.onPeerLeft = ()=>this._opponentLeft();
    this.mp.onMessage  = (type, data)=>this._onNetworkMessage(type, data);

    document.getElementById('mm-code-block').style.display = 'flex';
    document.getElementById('mm-room-code').textContent    = roomId;
    document.getElementById('mm-status').textContent       = '⏳ Ожидаем соперника…';
    document.getElementById('mm-status').style.color       = '';
  }

  _startAsGuest(roomId){
    if(!roomId){ alert('Введите код комнаты'); return; }
    if(typeof Multiplayer === 'undefined'){
      alert('multiplayer.js не загружен'); return;
    }
    if(this.mp) this.mp.close();
    this.myRole = 'guest';
    this.mp = new Multiplayer();
    this.mp.joinRoom(roomId);

    this.mp.onPeerJoined = ()=>{
      document.getElementById('mm-status').textContent  = '✅ Подключено! Выбирайте героя.';
      document.getElementById('mm-status').style.color  = '#06d6a0';
      setTimeout(()=>{
        document.getElementById('matchmaking-overlay').style.display = 'none';
        document.getElementById('char-select').style.display         = 'flex';
        const badge = document.getElementById('cs-mode-badge');
        const btn   = document.getElementById('cs-start-btn');
        if(badge) badge.textContent = '🌐 Онлайн (гость)';
        if(btn)  { btn.textContent = '🌐 Готов к бою!'; btn.disabled = false; }
        this.renderer.renderCharSelect();
      }, 1000);
    };
    this.mp.onPeerLeft = ()=>this._opponentLeft();
    this.mp.onMessage  = (type, data)=>this._onNetworkMessage(type, data);

    document.getElementById('mm-status').textContent = '🔄 Подключаемся…';
    document.getElementById('mm-status').style.color = '';
  }

  _opponentLeft(){
    this.animating = false;
    this.renderer.log('📡 Соперник отключился!', 'info');
    const toast = document.createElement('div');
    toast.className   = 'mp-toast';
    toast.textContent = '❌ Соперник покинул игру. Возврат в меню…';
    document.body.appendChild(toast);
    setTimeout(()=>{ toast.remove(); this.restart(); }, 3000);
  }

  _onNetworkMessage(type, data){
    if(type === 'PLAYER_READY'){
      this._guestClassId = data.classId;
      if(this._pendingHostClass)
        this._doStartOnlineBattle(this._pendingHostClass, this._guestClassId);
      return;
    }
    if(type === 'START'){
      this._doStartOnlineBattle(data.p0ClassId, data.p1ClassId, data.boardGrid);
      return;
    }
    if(type === 'PLAY_ACTIONS'){
      const { boardGrid, p0, p1, turnCount, final } = data;
      this._applyCharState(this.player, p0);
      this._applyCharState(this.ai,     p1);
      this._applyBoardState(boardGrid);
      this.turnCount  = turnCount;
      this.playerTurn = true;
      this.animating  = false;
      this._usedSkillsThisTurn.clear();
      this.renderer.render();
      this.renderer.updateTurnUI();
      if(!this.player.isAlive){ this._endGame(false); return; }
      if(final){ this._endGame(true); return; }
      this._beginSideTurn('player', ()=>this.renderer.log('🎮 Ваш ход!', 'player'));
      return;
    }
    if(type === 'INSTANT_ACTION'){
      this._onReceiveInstantAction(data);
      return;
    }
  }

  _onReceiveInstantAction(msg){
    const { type, data, boardGrid, p0, p1, turnCount } = msg;
    this._applyCharState(this.player, p0);
    this._applyCharState(this.ai,     p1);
    this._applyBoardState(boardGrid);
    this.turnCount  = turnCount;
    this.playerTurn = false;
    this.renderer.updateTurnUI();
    this.renderer.log('⏳ Ход соперника…', 'info');

    if(type === 'SKILL'){
      const result = this.executor.execute(data.skillId, this.ai, this.player, this.board);
      if(result){
        this._announceSkillResult(data.skillId, 'ai', result, ()=>{
          this.renderer.render();
          this._resolveBattleDeaths(()=>{
          const needsCascade = ['BURN_TYPE','EXPLODE_RANDOM','ARMAGEDDON','CONVERT_HEAL_TO_SWORD'].includes(result.action);
          if(needsCascade){
            if(result.fallen) this.renderer.renderBoard(result.fallen);
            else              this.renderer.renderBoard();
            setTimeout(()=>{
              this._runCascade('ai', this.ai, this.player, 0, ()=>this._onOpponentTurnComplete());
            }, GC.GEM_FALL_MS + 100);
          } else {
            this._onOpponentTurnComplete();
          }
          });
        });
      } else {
        this._onOpponentTurnComplete();
      }
    } else if(type === 'GEM_SWAP'){
      this.board.trySwap(data.r1, data.c1, data.r2, data.c2);
      this.animating = true;
      this.renderer.renderBoard();
      this._runCascade('ai', this.ai, this.player, 0, ()=>this._onOpponentTurnComplete());
    }
  }

  _onOpponentTurnComplete(){
    this.playerTurn = true;
    this.animating  = false;
    this._usedSkillsThisTurn.clear();
    this.renderer.render();
    this.renderer.updateTurnUI();
    this.renderer.log('🎮 Ваш ход!', 'player');
  }

  _sendInstantAction(type, data){
    if(this.mode !== 'online' || !this.mp) return;
    this.mp.send('INSTANT_ACTION', {
      type, data,
      boardGrid:  this._serializeBoard(),
      p0:         this._serializeChar(this.player),
      p1:         this._serializeChar(this.ai),
      turnCount:  this.turnCount,
    });
  }

  _sendFinalSync(){
    if(!this.mp) return;
    this.mp.send('PLAY_ACTIONS', {
      boardGrid:  this._serializeBoard(),
      p0:         this._serializeChar(this.player),
      p1:         this._serializeChar(this.ai),
      turnCount:  this.turnCount,
      final:      true,
    });
  }

  startBattleOnline(){
    const cid = this._selectedClass;
    if(!cid) return;

    if(this.myRole === 'host'){
      this._pendingHostClass = cid;
      this.mp.send('PLAYER_READY', { classId: cid });
      if(this._guestClassId){
        this._doStartOnlineBattle(cid, this._guestClassId);
      } else {
        const btn = document.getElementById('cs-start-btn');
        if(btn){ btn.textContent = '⏳ Ждём соперника…'; btn.disabled = true; }
      }
    } else {
      this.mp.send('PLAYER_READY', { classId: cid });
      const btn = document.getElementById('cs-start-btn');
      if(btn){ btn.textContent = '⏳ Ждём хоста…'; btn.disabled = true; }
    }
  }

  _doStartOnlineBattle(p0ClassId, p1ClassId, boardGrid=null){
    const myClassId  = this.myRole === 'host' ? p0ClassId : p1ClassId;
    const oppClassId = this.myRole === 'host' ? p1ClassId : p0ClassId;
    const oppCls     = GC.CLASSES[oppClassId] || {};
    const oppVar     = GC.ENEMY_VARIANTS[oppClassId] || {};

    this.board  = new GemBoard();
    if(boardGrid) this._applyBoardState(boardGrid);

    this.player = new Player(myClassId);
    this.ai     = new Character(oppClassId, {
      name:    oppVar.name     || oppCls.name     || 'Соперник',
      portrait:oppVar.portrait || oppCls.portrait || '👤',
    });

    this.renderer   = new UIRenderer(this);
    this.playerTurn = (this.myRole === 'host');
    this.animating  = false;
    this.turnCount  = 0;
    this._hellPresenceKey = null;

    if(this.myRole === 'host'){
      this.mp.send('START', {
        p0ClassId, p1ClassId,
        boardGrid: this._serializeBoard(),
      });
    }

    document.getElementById('char-select').style.display = 'none';
    document.getElementById('app').style.display         = '';
    this._enterBattleView();
    const btn = document.getElementById('cs-start-btn');
    if(btn){ btn.disabled = false; btn.textContent = '🌐 Готов к бою!'; }

    this.renderer.render();
    const myName  = GC.CLASSES[myClassId]?.name  || myClassId;
    const oppName = oppVar.name || oppCls.name   || oppClassId;
    this.renderer.log(`🌐 Онлайн бой! ${myName} vs ${oppName}`, 'info');
    if(!this.playerTurn) this.renderer.log('⏳ Ход противника — ждём…', 'info');
    else this._beginSideTurn('player');
  }

  _serializeChar(c){
    return {
      classId:c.classId, name:c.name, portrait:c.portrait,
      hp:c.hp, maxHp:c.maxHp, mana:c.mana, maxMana:c.maxMana,
      damage:c.damage,
      critChance:c.critChance, critPower:c.critPower,
      dodgeChance:c.dodgeChance, blockChance:c.blockChance, blockPower:c.blockPower,
      regen:c.regen, baseArmor:c.baseArmor, tempArmor:c.tempArmor,
      passives:[...c.passives], actives:[...c.actives],
      stunTurns:c.stunTurns, blindTurns:c.blindTurns, counterBlockTurns:c.counterBlockTurns,
      aura:c.aura, auraToggledThisTurn:!!c.auraToggledThisTurn,
      manaShieldTurns:c.manaShieldTurns, reflectTurns:c.reflectTurns, karmaTurns:c.karmaTurns,
      angelActive:!!c.angelActive, angelTurns:c.angelTurns || 0, angelMult:c.angelMult || 3,
      angelSavedActives:c.angelSavedActives ? [...c.angelSavedActives] : null,
      angelSavedPortrait:c.angelSavedPortrait || null,
      curse:c.curse ? {...c.curse} : null,
      plagueStacks:c.plagueStacks, plagueTurns:c.plagueTurns,
      plagueLastTick:c.plagueLastTick, plagueLastShielded:c.plagueLastShielded, plagueLastReflected:c.plagueLastReflected,
      igniteStacks:c.igniteStacks, igniteDamage:c.igniteDamage,
      igniteTimers:[...(c.igniteTimers || [])], igniteLastStacks:c.igniteLastStacks || 0,
      igniteLastTick:c.igniteLastTick, igniteLastShielded:c.igniteLastShielded, igniteLastReflected:c.igniteLastReflected,
      skillCooldowns:{...(c.skillCooldowns || {})},
      passiveCooldowns:{...(c.passiveCooldowns || {})},
      lastStandTurns:c.lastStandTurns || 0,
      mimicActive:!!c.mimicActive, mimicClassId:c.mimicClassId || null,
      possessTurns:c.possessTurns || 0,
      nativePassives:[...(c.nativePassives || [])], nativeActives:[...(c.nativeActives || [])],
      nativePortrait:c.nativePortrait, nativeMods:c.nativeMods ? {...c.nativeMods} : null,
      isAlive:c.isAlive, totalDmgDealt:c.totalDmgDealt,
    };
  }

  _applyCharState(c, s){
    Object.assign(c, {
      classId:s.classId, name:s.name, portrait:s.portrait,
      hp:s.hp, maxHp:s.maxHp, mana:s.mana, maxMana:s.maxMana,
      damage:s.damage,
      critChance:s.critChance, critPower:s.critPower,
      dodgeChance:s.dodgeChance, blockChance:s.blockChance, blockPower:s.blockPower,
      regen:s.regen, baseArmor:s.baseArmor, tempArmor:s.tempArmor,
      passives:s.passives, actives:s.actives,
      stunTurns:s.stunTurns, blindTurns:s.blindTurns ?? 0, counterBlockTurns:s.counterBlockTurns,
      aura:s.aura ?? null, auraToggledThisTurn: !!s.auraToggledThisTurn,
      manaShieldTurns:s.manaShieldTurns, reflectTurns:s.reflectTurns, karmaTurns:s.karmaTurns ?? 0,
      angelActive:!!s.angelActive, angelTurns:s.angelTurns ?? 0, angelMult:s.angelMult ?? 3,
      angelSavedActives:s.angelSavedActives ? [...s.angelSavedActives] : null,
      angelSavedPortrait:s.angelSavedPortrait || null,
      _angelEnded:false,
      curse:s.curse,
      plagueStacks:s.plagueStacks ?? 0, plagueTurns:s.plagueTurns ?? 0,
      plagueLastTick:s.plagueLastTick ?? 0, plagueLastShielded:s.plagueLastShielded ?? 0, plagueLastReflected:s.plagueLastReflected ?? 0,
      igniteStacks:s.igniteStacks ?? 0, igniteDamage:s.igniteDamage ?? 0,
      igniteTimers:[...(s.igniteTimers || [])], igniteLastStacks:s.igniteLastStacks ?? 0,
      igniteLastTick:s.igniteLastTick ?? 0, igniteLastShielded:s.igniteLastShielded ?? 0, igniteLastReflected:s.igniteLastReflected ?? 0,
      skillCooldowns:{...(s.skillCooldowns || {})},
      passiveCooldowns:{...(s.passiveCooldowns || {})},
      lastStandTurns:s.lastStandTurns ?? s.passiveCooldowns?.lastStand ?? 0,
      mimicActive:!!s.mimicActive, mimicClassId:s.mimicClassId || null,
      possessTurns:s.possessTurns ?? 0,
      nativePassives:[...(s.nativePassives || c.nativePassives || [])],
      nativeActives:[...(s.nativeActives || c.nativeActives || [])],
      nativePortrait:s.nativePortrait || c.nativePortrait,
      nativeMods:s.nativeMods ? {...s.nativeMods} : c.nativeMods,
      isAlive:s.isAlive, totalDmgDealt:s.totalDmgDealt,
    });
  }

  _serializeBoard(){
    return this.board.grid.map(row=>row.map(g=>g?g.type:null));
  }

  _applyBoardState(gridData){
    this.board.grid = gridData.map(row=>row.map(t=>t?new Gem(t):null));
  }

  startBattle(){
    if(this.mode === 'online'){ this.startBattleOnline(); return; }

    const cid = this._selectedClass;
    if(!cid) return;
    if(this.mode === 'survival'){
      if(!this._survivalQueue || this._survivalRunOver) this._beginSurvivalRun();
      this._selectedEnemyClass = this._survivalQueue[this._survivalIndex];
    }
    if(!this._selectedEnemyClass) return;

    const aiClassId = this._selectedEnemyClass;
    const aiVar     = GC.ENEMY_VARIANTS[aiClassId] || {};

    this.board      = new GemBoard();
    this.player     = new Player(cid);
    if(this.mode === 'survival' && this._survivalCarry){
      const carry = this._survivalCarry;
      if(carry.maxHp) this.player.maxHp = carry.maxHp;
      if(carry.maxMana != null) this.player.maxMana = carry.maxMana;
      this.player.hp = Math.max(1, Math.min(this.player.maxHp, carry.hp));
      this.player.mana = Math.max(0, Math.min(this.player.maxMana, carry.mana));
      this.player.skillCooldowns = { ...(carry.skillCooldowns || {}) };
      this.player.passiveCooldowns = { ...(carry.passiveCooldowns || {}) };
      this.player.lastStandTurns = this.player.getPassiveCooldown('lastStand');
      this.player._skillCdFresh = new Set();
      for(const key of ['damage', 'critChance', 'critPower', 'dodgeChance', 'blockChance', 'blockPower', 'regen']){
        if(typeof carry[key] === 'number') this.player[key] = carry[key];
      }
      this.player.nativeMods = {
        critChance: this.player.critChance,
        critPower: this.player.critPower,
        dodgeChance: this.player.dodgeChance,
        blockChance: this.player.blockChance,
        blockPower: this.player.blockPower,
      };
    }
    this.ai         = new AIPlayer(aiClassId, { name:aiVar.name, portrait:aiVar.portrait });
    this.renderer   = new UIRenderer(this);
    this.playerTurn = true; this.animating = false; this.turnCount = 0;
    this._battleEnded = false;
    this._survivalFightSettled = false;
    this._usedSkillsThisTurn = new Set();
    this._hellPresenceKey = null;
    this.autoBattle = false;
    this._clearAutoTurnTimer();

    document.getElementById('char-select').style.display = 'none';
    document.getElementById('app').style.display = '';
    this._enterBattleView();

    this.renderer.render();
    const fightNo = this.mode === 'survival' ? ` · бой ${this._survivalIndex + 1}/${this._survivalQueue.length}` : '';
    this.renderer.log(`⚔️ Бой начался! ${GC.CLASSES[cid].name} vs ${aiVar.name||GC.CLASSES[aiClassId].name}${fightNo}`, 'info');
    this._beginSideTurn('player');
  }

  toggleAutoBattle(){
    if(this.mode === 'online') return;
    this.autoBattle = !this.autoBattle;
    this.renderer.log(this.autoBattle ? '⏩ Автобой включён' : '🎮 Автобой выключен', 'info');
    this.renderer.render();
    if(this.autoBattle) this._scheduleAutoPlayerTurn();
    else this._clearAutoTurnTimer();
  }

  _clearAutoTurnTimer(){
    if(this._autoTurnTimer){
      clearTimeout(this._autoTurnTimer);
      this._autoTurnTimer = null;
    }
  }

  _scheduleAutoPlayerTurn(){
    this._clearAutoTurnTimer();
    if(!this.autoBattle || this.mode === 'online') return;
    if(!this.playerTurn || this.player.stunTurns > 0) return;
    if(!this.player?.isAlive || !this.ai?.isAlive) return;
    this._autoTurnTimer = setTimeout(()=>this._doAutoPlayerTurn(), GC.AI_DELAY_MS);
  }

  _doAutoPlayerTurn(){
    this._autoTurnTimer = null;
    if(!this.autoBattle || !this.playerTurn || this.animating) return;
    if(this.player.stunTurns > 0) return;
    if(!this.player.isAlive || !this.ai.isAlive) return;

    const skillId = this.player.chooseSkill(this.ai);
    if(skillId){
      this.animating = true;
      const result = this.executor.execute(skillId, this.player, this.ai, this.board);
      if(result){
        this._announceSkillResult(skillId, 'player', result, ()=>{
          this.renderer.render();
          this._resolveBattleDeaths(()=>{
          const needsCascade = ['BURN_TYPE','EXPLODE_RANDOM','ARMAGEDDON'].includes(result.action);
          if(needsCascade && result.fallen){
            this.renderer.renderBoard(result.fallen);
            setTimeout(()=>{
              this._runCascade('player', this.player, this.ai, 0, ()=>{
                this.animating = false;
                this._resolveBattleDeaths(()=>this._doAutoPlayerGemSwap());
              });
            }, GC.GEM_FALL_MS + 100);
          } else if(result.action === 'CONVERT_HEAL_TO_SWORD'){
            this.renderer.renderBoard();
            setTimeout(()=>{
              this._runCascade('player', this.player, this.ai, 0, ()=>{
                this.animating = false;
                this._resolveBattleDeaths(()=>this._doAutoPlayerGemSwap());
              });
            }, GC.GEM_FALL_MS + 100);
          } else {
            this.animating = false;
            this._doAutoPlayerGemSwap();
          }
          });
        });
        return;
      }
      this.animating = false;
    }
    this._doAutoPlayerGemSwap();
  }

  _doAutoPlayerGemSwap(){
    if(!this.playerTurn || !this.player.isAlive || !this.ai.isAlive) return;
    const move = this.player.chooseBestMove(this.board);
    if(!move){ this._afterPlayerTurn(); return; }
    this.playerMove(move.r1, move.c1, move.r2, move.c2);
  }

  _humanSide(){
    if(this.mode !== 'online' && this.playerTurn && this.ai?.possessTurns > 0) return null;
    if(this.playerTurn) return this.player?.stunTurns > 0 ? null : 'player';
    if(this.mode !== 'online' && this.player?.possessTurns > 0) {
      return this.ai?.stunTurns > 0 ? null : 'ai';
    }
    return null;
  }

  _tickPossession(demon){
    if(demon?.possessTurns > 0) demon.possessTurns--;
  }

  playerMove(r1,c1,r2,c2){
    const side = this._humanSide();
    if(!side || this.animating) return;
    if(this.autoBattle && this._autoTurnTimer) this._clearAutoTurnTimer();
    if(!this.board.trySwap(r1,c1,r2,c2)){
      this.renderer.log('❌ Нет совпадений!','info');
      this.renderer.renderBoard(); return;
    }
    if(this.mode === 'online') this._sendInstantAction('GEM_SWAP', {r1,c1,r2,c2});
    this.animating = true;
    this.renderer.renderBoard();
    if(side === 'ai'){
      this._runCascade('ai', this.ai, this.player, 0, ()=>{
        this._finishPossessedEnemyTurn();
      });
      return;
    }
    this._runCascade('player', this.player, this.ai, 0, ()=>{
      this._afterPlayerTurn();
    });
  }

  _finishPossessedEnemyTurn(){
    this.ai.onTurnEnd(this.player);
    this._noteAngelEnd(this.ai);
    if(this.ai._lastRegen > 0) this.renderer.flashPortrait('ai', 'heal');
    this._logCurseTick(this.player, 'player');
    this._logCurseTick(this.ai,     'ai');
    this._logPlagueTick(this.player, 'player');
    this._logPlagueTick(this.ai,     'ai');
    this._logIgniteTick(this.player, 'player');
    this._logIgniteTick(this.ai,     'ai');
    this._tickPossession(this.player);
    this.animating = false;
    this.renderer.render();
    this._resolveBattleDeaths(()=>this._endAiTurn());
  }

  _afterPlayerTurn(){
    this.player.onTurnEnd(this.ai);
    this._noteAngelEnd(this.player);
    if(this.player._lastRegen > 0) this.renderer.flashPortrait('player', 'heal');
    if(this.ai.possessTurns > 0) this._tickPossession(this.ai);
    this.turnCount++;
    this._logCurseTick(this.ai,     'ai');
    this._logCurseTick(this.player, 'player');
    this._logPlagueTick(this.ai,     'ai');
    this._logPlagueTick(this.player, 'player');
    this._logIgniteTick(this.ai,     'ai');
    this._logIgniteTick(this.player, 'player');
    this.renderer.render();
    this._resolveBattleDeaths(()=>{
      if(this.mode === 'online'){
        this.playerTurn = false; this.animating = false;
        this.renderer.updateTurnUI();
        this.renderer.log('⏳ Ход соперника…', 'info');
      } else {
        this._startAiTurn();
      }
    });
  }

  useSkill(skillId){
    const side = this._humanSide();
    if(!side || this.animating) return;
    if(this.autoBattle) return;
    const caster = side === 'player' ? this.player : this.ai;
    const target = side === 'player' ? this.ai : this.player;
    if(caster.stunTurns > 0) return;
    const sk = GC.SKILLS[skillId];
    if(!sk || !caster.actives.includes(skillId) || !caster.canUseSkill(skillId, target)) return;
    if(skillId === 'possess' && this.mode === 'online') return;
    const reverting = skillId === 'mirrorForm' && caster.mimicActive;
    if(!sk.aura && this._usedSkillsThisTurn.has(skillId) && !reverting) return;
    if(!sk.aura) this._usedSkillsThisTurn.add(skillId);
    if(this.mode === 'online') this._sendInstantAction('SKILL', { skillId });
    this.animating = true;
    const result = this.executor.execute(skillId, caster, target, this.board);
    if(!result){ this.animating = false; return; }

    this._announceSkillResult(skillId, side, result, ()=>{
      this.renderer.render();
      this._resolveBattleDeaths(()=>{
      const needsCascade = ['BURN_TYPE','EXPLODE_RANDOM','ARMAGEDDON'].includes(result.action);
      if(needsCascade && result.fallen){
        this.renderer.renderBoard(result.fallen);
        setTimeout(()=>{
          this._runCascade(side, caster, target, 0, ()=>{
            this.animating = false; this.renderer.render();
            this._resolveBattleDeaths();
          });
        }, GC.GEM_FALL_MS + 100);
      } else if(result.action === 'CONVERT_HEAL_TO_SWORD'){
        this.renderer.renderBoard();
        setTimeout(()=>{
          this._runCascade(side, caster, target, 0, ()=>{
            this.animating = false;
            this.renderer.render();
            this._resolveBattleDeaths();
          });
        }, GC.GEM_FALL_MS + 100);
      } else {
        this.animating = false; this.renderer.render();
      }
      });
    });
  }

  _announceSkillResult(skillId, side, result, done){
    const sk    = GC.SKILLS[skillId];
    const aSide = side;
    const dSide = side==='player' ? 'ai' : 'player';
    const aName = side==='player' ? this.player.name : this.ai.name;
    const dName = side==='player' ? this.ai.name     : this.player.name;

    this.renderer.log(`✨ ${aName} применяет: ${sk.name}!`, 'skill');
    SFX.play('skill');
    if(result.karma){
      const karma = result.karma;
      if(karma.dodged){
        this.renderer.log(`☯️ Карма: ${aName} уклонился`, 'dodge');
        this.renderer.float('УКЛОН!', aSide, 'dodge');
      } else if(karma.reflected){
        this.renderer.log(`☯️ Карма отражена: ${dName} получает ${karma.reflected} урона`, 'skill');
        this.renderer.float(`☯️ −${karma.reflected}`, dSide, 'damage');
      } else {
        this.renderer.log(`☯️ Карма: ${aName} получает ${karma.damage} урона за потраченную ману`, 'skill');
        this.renderer.float(`☯️ −${karma.damage}`, aSide, 'damage');
      }
    }

    switch(result.action){
      case 'BURN_TYPE':
        if(!result.count){
          this.renderer.log(`🔥 На поле нет рун ${GEM_EMOJI[result.gemType]}`, 'info');
        } else if(result.dodged){
          this.renderer.log(`💨 ${dName} уклонился!`, 'dodge');
          this.renderer.float('УКЛОН!', dSide, 'dodge');
        } else {
          this.renderer.log(`🔥 ${result.count} рун сожжено → —${result.damage} урона`, 'crit');
          this.renderer.float(`🔥 —${result.damage}`, dSide, 'damage');
        }
        break;

      case 'DRAIN_HP':
        this.renderer.log(`🩸 —${result.damage} у ${dName}, +${result.healed} себе`, 'skill');
        this.renderer.float(`🩸 —${result.damage}`, dSide, 'damage');
        this.renderer.float(`🩸 +${result.healed}`,  aSide, 'heal');
        break;

      case 'LIFE_SWAP': {
        this.renderer.log(`🔄 Обмен жизнями! HP: ${result.casterHp} ↔ ${result.targetHp}`, 'skill');
        this.renderer.float('🔄 ОБМЕН', aSide, 'skill');
        this.renderer.float('🔄 ОБМЕН', dSide, 'skill');
        break;
      }

      case 'HEAL_PERCENT':
        this.renderer.log(`✨ Святой свет: +${result.healed} HP`, 'heal');
        this.renderer.float(`✨ +${result.healed}`, aSide, 'heal');
        if(result.overhealDmg > 0){
          this.renderer.log(`💫 Переизбыток → ${result.overhealDmg} урона ${dName}!`, 'crit');
          setTimeout(()=>this.renderer.float(`💫 —${result.overhealDmg}`, dSide, 'damage'), 350);
        }
        break;

      case 'STUN':
        if(result.blocked){
          this.renderer.log(`✨ ${result.reflected ? aName : dName} невосприимчив к оглушению`, 'skill');
        } else {
          this.renderer.log(`⚡ ${result.reflected ? aName : dName} оглушён на ${result.turns} хода!${result.reflected ? ' · отражено' : ''}`, 'stun');
          this.renderer.float('💤 ОГЛУШЕНИЕ', result.reflected ? aSide : dSide, 'skill');
        }
        break;

      case 'BLIND':
        if(result.blocked){
          this.renderer.log(`✨ ${result.reflected ? aName : dName} невосприимчив к ослеплению`, 'skill');
        } else {
          this.renderer.log(`☀️ ${result.reflected ? aName : dName} ослеплён на ${result.turns} хода!${result.reflected ? ' · отражено' : ''}`, 'skill');
          this.renderer.float('☀️ ОСЛЕПЛЕНИЕ', result.reflected ? aSide : dSide, 'skill');
        }
        break;

      case 'MIRROR_FORM':
        if(result.reverted){
          this.renderer.log(`🔥 ${aName} возвращает свой облик`, 'skill');
          this.renderer.float(`🔥 СВОЙ ОБЛИК`, aSide, 'skill');
        } else {
          this.renderer.log(`🔥 ${aName} принимает облик: ${result.formName}`, 'skill');
          this.renderer.float(`🔥 ${result.formName}`, aSide, 'skill');
        }
        break;

      case 'POSSESS':
        if(result.blocked){
          this.renderer.log(`✨ ${dName} невосприимчив к одержимости`, 'skill');
        } else {
          this.renderer.log(`😈 ${aName} овладевает противником на ${turnsLabel(result.turns)}`, 'skill');
          this.renderer.float(`😈 ОДЕРЖИМОСТЬ`, aSide, 'skill');
        }
        break;

      case 'TAKE_SOUL':
        this.renderer.log(`☠️ ${aName} забирает душу ${dName}!`, 'skill');
        this.renderer.float('☠️ ЗАБИРАЕТ ДУШУ', dSide, 'damage');
        break;

      case 'GUARD':
        this.renderer.log(`🛡️ Глухая оборона активна на ${result.turns} хода!`, 'armor');
        this.renderer.float(`🛡️ ОБОРОНА`, aSide, 'armor');
        break;

      case 'TOGGLE_AURA':
        if(!result.aura){
          this.renderer.log(`Аура выключена`, 'info');
          this.renderer.float(`АУРА ВЫКЛ`, aSide, 'skill');
        } else if(result.aura === 'attack'){
          this.renderer.log(`⚔️ Аура атаки включена`, 'skill');
          this.renderer.float(`⚔️ АУРА АТАКИ`, aSide, 'skill');
        } else {
          this.renderer.log(`🛡️ Аура защиты включена`, 'skill');
          this.renderer.float(`🛡️ АУРА ЗАЩИТЫ`, aSide, 'skill');
        }
        break;

      case 'MANA_SHIELD':
        this.renderer.log(`🔮 Щит маны активен на ${result.turns} хода!`, 'mana');
        this.renderer.float(`🔮 ЩИТМАНЫ`, aSide, 'mana');
        break;

      case 'CURSE': {
        const cursedName = result.reflected ? aName : dName;
        const cursedSide = result.reflected ? aSide : dSide;
        if(result.blocked){
          this.renderer.log(`✨ ${cursedName} невосприимчив к проклятью`, 'skill');
          break;
        }
        if(result.refreshed){
          this.renderer.log(`🩻 Проклятье обновлено: ${cursedName}, ${result.turns} хода (−${Math.round(result.hpPercent*100)}% HP/ход)${result.reflected ? ' · отражено' : ''}`, 'skill');
        } else {
          this.renderer.log(`🩻 ${cursedName} проклят на ${result.turns} хода (−${Math.round(result.hpPercent*100)}% HP/ход)!${result.reflected ? ' · отражено' : ''}`, 'skill');
        }
        this.renderer.float(`🩻 ПРОКЛЯТЬЕ`, cursedSide, 'skill');
        break;
      }

      case 'DAMAGE_REFLECT':
        this.renderer.log(`🪞 Отражение активно на ${result.turns} хода!`, 'armor');
        this.renderer.float(`🪞 ОТРАЖЕНИЕ`, aSide, 'armor');
        break;

      case 'KARMA':
        this.renderer.log(`☯️ Карма активна на ${result.turns} хода`, 'skill');
        this.renderer.float(`☯️ КАРМА`, aSide, 'skill');
        break;

      case 'ANGEL_FORM':
        this.renderer.log(`👼 ${aName} принимает ангельский облик на ${result.turns} хода. HP ${result.hp}/${result.maxHp}, мана ${result.mana}/${result.maxMana}, урон ${result.damage}`, 'skill');
        this.renderer.float('👼 АНГЕЛ', aSide, 'skill');
        break;

      case 'SOUL_DRAIN': {
        const d = result.drain;
        const parts = [];
        if(d.hp) parts.push(`❤️ ${d.hp}`);
        if(d.mana) parts.push(`💙 ${d.mana}`);
        if(d.armor) parts.push(`🛡️ −${d.armor}`);
        if(d.dodge) parts.push(`💨 +${Math.round(d.dodge*100)}%`);
        if(d.crit) parts.push(`💥 +${Math.round(d.crit*100)}%`);
        if(d.damage) parts.push(`⚔️ +${d.damage}`);
        if(d.maxHp) parts.push(`❤️ max +${d.maxHp}`);
        if(d.maxMana) parts.push(`💙 max +${d.maxMana}`);
        if(parts.length > 0){
          this.renderer.log(`💀 Вытягивание души: ${parts.join(', ')}`, 'skill');
          this.renderer.float(`💀 ДУША`, aSide, 'skill');
        }
        break;
      }

      case 'EXPLODE_RANDOM':
        this.renderer.log(`💥 Взрыв ${GEM_EMOJI[result.gemType]}! ${result.count} рун сожжено`, 'skill');
        this.renderer.float(`💥 ${GEM_EMOJI[result.gemType]}×${result.count}`, aSide, 'skill');
        this._broadcastResults(result.results, side);
        break;

      case 'ARMAGEDDON':
        this.renderer.log(`☄️ АРМАГЕДДОН! ${result.count} рун сожжено`, 'crit');
        this.renderer.float(`☄️ АРМАГЕДДОН`, aSide, 'skill');
        this._broadcastResults(result.results, side);
        break;

      case 'CONVERT_HEAL_TO_SWORD':
        this.renderer.log(`💀 ${aName}: ${result.converted} рун исцеления → руны атаки!`, 'skill');
        this.renderer.float(`💀 🧪→⚔️ ×${result.converted}`, aSide, 'skill');
        done(); return;
    }
    if(!['EXPLODE_RANDOM','ARMAGEDDON'].includes(result.action)){
      const defChar = dSide==='player' ? this.player : this.ai;
      if(defChar._lastStandUsed) this._announceLastStand(dSide, dName);
      this._ensureUndying(dSide);
    }
    if(result.karma){
      const atkChar = aSide==='player' ? this.player : this.ai;
      if(atkChar._lastStandUsed) this._announceLastStand(aSide, aName);
      this._ensureUndying(aSide);
    }
    setTimeout(()=>this._afterUndying(done), 700);
  }

  _announceLastStand(side, name){
    this.renderer.log(`🏰 ${name} выжил!`, 'skill');
    this.renderer.float(`🏰 ВЫЖИЛ`, side, 'skill');
    SFX.play('revive');
    this._showReviveState(side, 2000, 'ВЫЖИЛ');
  }

  _runCascade(side, atk, def, lvl, done){
    const matches = this.board.findMatches();
    if(!matches.length){ done(); return; }

    const mult = 1;
    if(lvl > 0) this.renderer.log(`🔗 КАСКАД ×${lvl+1}!`, 'cascade');

    this.renderer.markMatchedCells(matches);

    this._resolveStaggered(matches, side, atk, def, mult, ()=>{
      this.board.removeMatches(matches);
      const fallen = this.board.applyGravity();
      if(!this.board.hasValidMoves()){
        this.board.shuffle();
        this.renderer.log('🔀 Нет ходов — доска перемешана!', 'info');
      }
      this.renderer.renderBoard(fallen);
      this.renderer.renderPanel('player', this.player);
      this.renderer.renderPanel('ai',     this.ai);
      if(!def.isAlive || !atk.isAlive){ done(); return; }
      setTimeout(()=>this._runCascade(side, atk, def, lvl+1, done), GC.GEM_FALL_MS + GC.CASCADE_PAUSE_MS);
    });
  }

  _resolveStaggered(matches, side, atk, def, mult, done){
    let i=0;
    const next=()=>{
      if(i >= matches.length){
        const elapsed = matches.length * GC.STAGGER_MS;
        setTimeout(done, Math.max(0, GC.GEM_POP_MS - elapsed + 80));
        return;
      }
      const m = matches[i++];
      const results = this.resolver.resolve([m], atk, def, mult);
      this._broadcastResults(results, side);
      this.renderer.renderPanel('player', this.player);
      this.renderer.renderPanel('ai',     this.ai);
      const dSide = side==='player' ? 'ai' : 'player';
      this._ensureUndying(dSide);
      this._afterUndying(()=>setTimeout(next, GC.STAGGER_MS));
    };
    next();
  }

  _startAiTurn(){
    if(this.mode === 'online') return;
    if(!this.player?.isAlive || !this.ai?.isAlive){
      this._resolveBattleDeaths();
      return;
    }
    this.playerTurn = false; this.animating = false;
    this._usedSkillsThisTurn.clear();
    this.renderer.updateTurnUI();
    this._beginSideTurn('ai', ()=>{
      if(this.ai.stunTurns > 0){
        this.ai.stunTurns--;
        this.renderer.log(`💤 ${this.ai.name} оглушён! Пропускает ход (осталось ${this.ai.stunTurns})`, 'stun');
        this.renderer.renderPanel('ai', this.ai);
        if(this.player.possessTurns > 0) this._tickPossession(this.player);
        setTimeout(()=>this._endAiTurn(), 800);
        return;
      }
      if(this.player.possessTurns > 0){
        this.renderer.render();
        this.renderer.updateTurnUI();
        this.renderer.log(`😈 Вы ходите за ${this.ai.name} (${this.player.possessTurns})`, 'player');
        if(this.autoBattle) setTimeout(()=>this._doAiTurn(), GC.AI_DELAY_MS);
        return;
      }
      setTimeout(()=>this._doAiTurn(), GC.AI_DELAY_MS);
    });
  }

  _doAiTurn(){
    const skillId = this.ai.chooseSkill(this.player);
    if(skillId){
      const result = this.executor.execute(skillId, this.ai, this.player, this.board);
      if(result){
        this._announceSkillResult(skillId, 'ai', result, ()=>{
          this.renderer.render();
          this._resolveBattleDeaths(()=>{
          const needsCascade = ['BURN_TYPE','EXPLODE_RANDOM','ARMAGEDDON'].includes(result.action);
          if(needsCascade && result.fallen){
            this.renderer.renderBoard(result.fallen);
            setTimeout(()=>{
              this._runCascade('ai', this.ai, this.player, 0, ()=>this._doAiGemSwap());
            }, GC.GEM_FALL_MS + 100);
          } else if(result.action === 'CONVERT_HEAL_TO_SWORD'){
            this.renderer.renderBoard();
            setTimeout(()=>{
              this._runCascade('ai', this.ai, this.player, 0, ()=>this._doAiGemSwap());
            }, GC.GEM_FALL_MS + 100);
          } else {
            this._doAiGemSwap();
          }
          });
        });
        return;
      }
    }
    this._doAiGemSwap();
  }

  _doAiGemSwap(){
    const move = this.ai.chooseBestMove(this.board);
    if(!move){ this._endAiTurn(); return; }
    const ok = this.board.trySwap(move.r1, move.c1, move.r2, move.c2);
    if(!ok){ this._endAiTurn(); return; }
    this.animating = true;
    this.renderer.renderBoard();
    this._runCascade('ai', this.ai, this.player, 0, ()=>{
      this.ai.onTurnEnd(this.player);
      this._noteAngelEnd(this.ai);
      if(this.ai._lastRegen > 0) this.renderer.flashPortrait('ai', 'heal');
      this._logCurseTick(this.player, 'player');
      this._logCurseTick(this.ai,     'ai');
      this._logPlagueTick(this.player, 'player');
      this._logPlagueTick(this.ai,     'ai');
      this._logIgniteTick(this.player, 'player');
      this._logIgniteTick(this.ai,     'ai');
      if(this.player.possessTurns > 0) this._tickPossession(this.player);
      this.renderer.render();
      this._resolveBattleDeaths(()=>this._endAiTurn());
    });
  }

  _logCurseTick(char, side){
    if(!char.curse) return;
    const otherSide = side === 'player' ? 'ai' : 'player';
    if(char.curse.lastShielded > 0){
      this.renderer.log(`🔮 Щит маны поглотил проклятье: −${char.curse.lastShielded} маны`, 'mana');
      this.renderer.float(`🔮 −${char.curse.lastShielded}`, side, 'mana');
      char.curse.lastShielded = 0;
    }
    if(char.curse.lastReflected > 0){
      this.renderer.log(`🪞 Проклятье отражено! —${char.curse.lastReflected} HP`, 'skill');
      this.renderer.float(`🪞 —${char.curse.lastReflected}`, otherSide, 'damage');
      char.curse.lastReflected = 0;
    }
    if(char.curse.lastTick > 0){
      this.renderer.log(`🩻 Проклятье жжёт ${char.name}: —${char.curse.lastTick} HP`, 'skill');
      this.renderer.float(`🩻 —${char.curse.lastTick}`, side, 'damage');
      char.curse.lastTick = 0;
    }
    if(char.curse.turns <= 0) char.curse = null;
  }

  _logPlagueTick(char, side){
    const otherSide = side === 'player' ? 'ai' : 'player';
    if(char.plagueLastShielded > 0){
      this.renderer.log(`🔮 Щит маны поглотил чуму: −${char.plagueLastShielded} маны`, 'mana');
      this.renderer.float(`🔮 −${char.plagueLastShielded}`, side, 'mana');
      char.plagueLastShielded = 0;
    }
    if(char.plagueLastReflected > 0){
      this.renderer.log(`🪞 Чума отражена! —${char.plagueLastReflected} HP`, 'skill');
      this.renderer.float(`🪞 —${char.plagueLastReflected}`, otherSide, 'damage');
      char.plagueLastReflected = 0;
    }
    if(char.plagueLastTick > 0){
      this.renderer.log(`🦠 Чума ×${char.plagueStacks+1}: ${char.name} —${char.plagueLastTick} HP`, 'skill');
      this.renderer.float(`🦠 —${char.plagueLastTick}`, side, 'damage');
      char.plagueLastTick = 0;
    }
  }

  _logIgniteTick(char, side){
    const otherSide = side === 'player' ? 'ai' : 'player';
    if(char.igniteLastShielded > 0){
      this.renderer.log(`🔮 Щит маны поглотил воспламенение: −${char.igniteLastShielded} маны`, 'mana');
      this.renderer.float(`🔮 −${char.igniteLastShielded}`, side, 'mana');
      char.igniteLastShielded = 0;
    }
    if(char.igniteLastReflected > 0){
      this.renderer.log(`🪞 Воспламенение отражено! —${char.igniteLastReflected} HP`, 'skill');
      this.renderer.float(`🪞 —${char.igniteLastReflected}`, otherSide, 'damage');
      char.igniteLastReflected = 0;
    }
    if(char.igniteLastTick > 0){
      this.renderer.log(`🔥 Воспламенение ×${char.igniteLastStacks || char.igniteStacks}: ${char.name} —${char.igniteLastTick} HP`, 'skill');
      this.renderer.float(`🔥 —${char.igniteLastTick}`, side, 'damage');
      char.igniteLastTick = 0;
    }
  }

  _logRevived(side){
    const char = side === 'player' ? this.player : this.ai;
    this.renderer.log(`💫 БЕССМЕРТИЕ! ${char.name} воскресает с ${char.hp} HP!`, 'crit');
    this.renderer.float(`💫 ВОСКРЕС!`, side, 'skill');
  }

  _ensureUndying(side){
    const char = side === 'player' ? this.player : this.ai;
    if(!char?._revived || this._undyingPlaying) return;
    this._playUndyingSequence(side);
  }

  _afterUndying(done){
    if(!done) return;
    if(this._undyingPlaying) this._undyingDoneQueue.push(done);
    else done();
  }

  _playUndyingSequence(side){
    const char = side === 'player' ? this.player : this.ai;
    if(!char) return;
    this._undyingPlaying = true;
    char._revived = false;
    char._undyingPhase = 'dying';
    this.renderer.log(`💀 ${char.name} пал...`, 'ai');
    this.renderer.renderPanel(side, char);
    this._showDeathState(side);

    const deathMs = GC.UNDYING_DEATH_MS ?? 3000;
    const reviveMs = GC.REVIVE_ANIM_MS ?? 2000;
    this._undyingTimeout = setTimeout(()=>{
      this._hideDeathState(side);
      char._undyingPhase = null;
      this._logRevived(side);
      SFX.play('revive');
      this._showReviveState(side, reviveMs);
      this.renderer.renderPanel(side, char);
      this._undyingTimeout = setTimeout(()=>{
        this._undyingPlaying = false;
        this._undyingTimeout = null;
        const queued = this._undyingDoneQueue.splice(0);
        queued.forEach(fn=>fn());
      }, reviveMs);
    }, deathMs);
  }

  _clearUndyingSequence(){
    clearTimeout(this._undyingTimeout);
    this._undyingTimeout = null;
    this._undyingPlaying = false;
    this._undyingDoneQueue = [];
    if(this.player) this.player._undyingPhase = null;
    if(this.ai) this.ai._undyingPhase = null;
    this._hideDeathState('player');
    this._hideDeathState('ai');
    const playerPanel = document.getElementById('player-panel');
    const aiPanel = document.getElementById('ai-panel');
    if(playerPanel){ playerPanel.classList.remove('reviving'); delete playerPanel.dataset.reviveLabel; }
    if(aiPanel){ aiPanel.classList.remove('reviving'); delete aiPanel.dataset.reviveLabel; }
  }

  _resolveBattleDeaths(continueFn){
    if(this.player._lastStandUsed) this._announceLastStand('player', this.player.name);
    if(this.ai._lastStandUsed) this._announceLastStand('ai', this.ai.name);
    this._ensureUndying('player');
    this._ensureUndying('ai');
    this._afterUndying(()=>{
      if(!this.player?.isAlive){
        this._endGame(false);
        return;
      }
      if(!this.ai?.isAlive){
        if(this.mode === 'online') this._sendFinalSync();
        this._endGame(true);
        return;
      }
      if(continueFn) continueFn();
    });
  }

  _endAiTurn(){
    if(!this.player?.isAlive || !this.ai?.isAlive){
      this._resolveBattleDeaths();
      return;
    }
    if(this.player.stunTurns > 0){
      this.playerTurn = true;
      this._beginSideTurn('player', ()=>{
        this.player.stunTurns--;
        this.renderer.log(`💤 Вы оглушены! Пропускаете ход (осталось ${this.player.stunTurns})`, 'stun');
        this.renderer.renderPanel('player', this.player);
        this.player.onTurnEnd(this.ai);
        this._noteAngelEnd(this.player);
        if(this.player._lastRegen > 0) this.renderer.flashPortrait('player', 'heal');
        if(this.ai.possessTurns > 0) this._tickPossession(this.ai);
        this.turnCount++;
        this._logCurseTick(this.player, 'player');
        this._logCurseTick(this.ai,     'ai');
        this._logPlagueTick(this.player, 'player');
        this._logPlagueTick(this.ai,     'ai');
        this._logIgniteTick(this.player, 'player');
        this._logIgniteTick(this.ai,     'ai');
        this.renderer.render();
        this.renderer.updateTurnUI();
        this._usedSkillsThisTurn.clear();
        this._resolveBattleDeaths(()=>setTimeout(()=>this._startAiTurn(), 800));
      });
      return;
    }
    this.playerTurn = true; this.animating = false;
    this._usedSkillsThisTurn.clear();
    this._beginSideTurn('player', ()=>{
      this.renderer.render();
      if(this.ai.possessTurns > 0){
        this.renderer.updateTurnUI();
        this.renderer.log(`😈 ${this.ai.name} ходит за вас (${this.ai.possessTurns})`, 'ai');
        setTimeout(()=>this._doPossessedPlayerTurn(), GC.AI_DELAY_MS);
        return;
      }
      this.renderer.log(this.autoBattle ? '⏩ Автобой: ход героя' : '🎮 Ваш ход!', 'player');
      if(this.autoBattle) this._scheduleAutoPlayerTurn();
    });
  }

  _doPossessedPlayerTurn(){
    if(!this.playerTurn || !this.player?.isAlive || !this.ai?.isAlive) return;
    if(this.player.stunTurns > 0) return;
    const skillId = this.player.chooseSkill(this.ai);
    if(skillId){
      this.animating = true;
      const result = this.executor.execute(skillId, this.player, this.ai, this.board);
      if(result){
        this._announceSkillResult(skillId, 'player', result, ()=>{
          this.renderer.render();
          this._resolveBattleDeaths(()=>{
            const needsCascade = ['BURN_TYPE','EXPLODE_RANDOM','ARMAGEDDON'].includes(result.action);
            if(needsCascade && result.fallen){
              this.renderer.renderBoard(result.fallen);
              setTimeout(()=>{
                this._runCascade('player', this.player, this.ai, 0, ()=>{
                  this.animating = false;
                  this._resolveBattleDeaths(()=>this._doPossessedPlayerGemSwap());
                });
              }, GC.GEM_FALL_MS + 100);
            } else if(result.action === 'CONVERT_HEAL_TO_SWORD'){
              this.renderer.renderBoard();
              setTimeout(()=>{
                this._runCascade('player', this.player, this.ai, 0, ()=>{
                  this.animating = false;
                  this._resolveBattleDeaths(()=>this._doPossessedPlayerGemSwap());
                });
              }, GC.GEM_FALL_MS + 100);
            } else {
              this.animating = false;
              this._doPossessedPlayerGemSwap();
            }
          });
        });
        return;
      }
      this.animating = false;
    }
    this._doPossessedPlayerGemSwap();
  }

  _doPossessedPlayerGemSwap(){
    if(!this.playerTurn || !this.player.isAlive || !this.ai.isAlive) return;
    const move = this.player.chooseBestMove(this.board);
    if(!move){ this._afterPlayerTurn(); return; }
    if(!this.board.trySwap(move.r1, move.c1, move.r2, move.c2)){ this._afterPlayerTurn(); return; }
    this.animating = true;
    this.renderer.renderBoard();
    this._runCascade('player', this.player, this.ai, 0, ()=>{
      this._afterPlayerTurn();
    });
  }

  _beginSideTurn(side, continueFn){
    const victim = side === 'player' ? this.player : this.ai;
    const demon  = side === 'player' ? this.ai     : this.player;
    if(victim?.angelActive && victim.isAlive){
      const healed = victim.heal(Math.round(victim.maxHp * 0.15));
      if(healed > 0){
        this.renderer.log(`💚 ${victim.name} восстанавливает ${healed} HP светом ангела`, 'heal');
        this.renderer.float(`💚 +${healed}`, side, 'heal');
        this.renderer.flashPortrait(side, 'heal');
        this.renderer.render();
      }
    }
    const key = `${this.turnCount}:${side}`;
    if(this._hellPresenceKey !== key && demon?.passives?.includes('hellPresence') && victim?.isAlive && demon.isAlive){
      this._hellPresenceKey = key;
      const raw = demon.damage;
      const res = victim.receiveDamage(raw, demon);
      demon.totalDmgDealt += res.damage;
      const vSide = side;
      if(res.dodged){
        this.renderer.log(`💨 ${victim.name} уклонился от адского пламени!`, 'dodge');
        this.renderer.float('УКЛОН!', vSide, 'dodge');
      } else {
        this.renderer.log(`🔥 Адское присутствие: ${victim.name} получает ${res.damage} урона от огня`, 'damage');
        this.renderer.float(`🔥 —${res.damage}`, vSide, 'damage');
      }
      if(res.lastStand) this.renderer.log(`🏰 ${victim.name} выжил!`, 'skill');
      this.renderer.render();
      this._resolveBattleDeaths(continueFn);
      return;
    }
    if(continueFn) continueFn();
  }

  _broadcastResults(results, side){
    const aSide = side;
    const dSide = side==='player' ? 'ai' : 'player';
    const aName = side==='player' ? this.player.name : this.ai.name;
    const dName = side==='player' ? this.ai.name     : this.player.name;

    for(const r of results){
      switch(r.effect){
        case 'damage':
          if(r.dodged){
            this.renderer.log(`💨 ${dName} уклонился!`, 'dodge');
            this.renderer.float('УКЛОН!', dSide, 'dodge');
            SFX.play('dodge');
          } else if(r.reflected > 0 && r.value === 0){
            this.renderer.log(`🪞 ${dName} отразил весь урон!`, 'armor');
            this.renderer.float(`🪞 ОТРАЖЕНО`, dSide, 'armor');
            SFX.play('reflect');
          } else if(r.blocked || r.counter){
            if(r.blocked){
              this.renderer.log(`🛡️ ${dName} заблокировал! —${r.value}`, 'block');
              this.renderer.float(`🛡️ —${r.value}`, dSide, 'block');
              SFX.play('block');
            } else {
              const cs = r.crit ? ' ⚡КРИТ!' : '';
              this.renderer.log(`⚔️ ${aName} → ${r.value} урона${cs}`, r.crit?'crit':'damage');
              this.renderer.float(`${r.crit?'💥':'⚔️'} —${r.value}`, dSide, r.crit?'crit':'damage');
              SFX.play(r.crit ? 'crit' : 'damage');
            }
            if(r.counter){
              this.renderer.log(`⚔️ ${dName} контратакует! —${r.counterDamage} ${aName}`, 'crit');
              this.renderer.float(`⚔️ КОНТРА`, dSide, 'armor');
              if(r.counterDamage > 0) this.renderer.float(`⚔️ —${r.counterDamage}`, aSide, 'damage');
              SFX.play('counter');
            }
          } else {
            const cs = r.crit ? ' ⚡КРИТ!' : '';
            this.renderer.log(`⚔️ ${aName} → ${r.value} урона${cs}`, r.crit?'crit':'damage');
            this.renderer.float(`${r.crit?'💥':'⚔️'} —${r.value}`, dSide, r.crit?'crit':'damage');
            SFX.play(r.crit ? 'crit' : 'damage');
          }
          if(r.shielded > 0){
            this.renderer.log(`🔮 Щит маны поглотил ${r.shielded}`, 'mana');
            this.renderer.float(`🔮 −${r.shielded}`, dSide, 'mana');
            SFX.play('mana');
          }
          if(r.reflected > 0){
            this.renderer.log(`🪞 Урон отражён обратно! —${r.reflected} по ${aName}!`, 'skill');
            this.renderer.float(`🪞 —${r.reflected}`, aSide, 'damage');
          }
          if(r.vampHeal > 0){
            this.renderer.log(`🩸 Кровопийца: +${r.vampHeal} HP`, 'heal');
            setTimeout(()=>this.renderer.float(`🩸 +${r.vampHeal}`, aSide, 'heal'), 300);
            SFX.play('heal');
          }
          if(r.plagueApplied){
            const plagueSide = r.debuffReflected ? aSide : dSide;
            const plagueName = r.debuffReflected ? aName : dName;
            this.renderer.log(`🦠 Чума! ${plagueName} ×${r.plagueStacks} стак (${GC.PASSIVES.plagueMark.turns} ходов)${r.debuffReflected ? ' · отражено' : ''}`, 'skill');
            this.renderer.float(`🦠×${r.plagueStacks}`, plagueSide, 'skill');
            SFX.play('curse');
          }
          if(r.igniteApplied){
            const igniteSide = r.debuffReflected ? aSide : dSide;
            const igniteName = r.debuffReflected ? aName : dName;
            this.renderer.log(`🔥 Воспламенение! ${igniteName} ×${r.igniteStacks} на ${GC.PASSIVES.fireSword.turns} хода (−${r.igniteDamage} за стак)${r.debuffReflected ? ' · отражено' : ''}`, 'skill');
            this.renderer.float(`🔥×${r.igniteStacks}`, igniteSide, 'skill');
            SFX.play('curse');
          }
          if(r.revived){
            this._ensureUndying(dSide);
          }
          if(r.lastStand){
            this._announceLastStand(dSide, dName);
          }
          break;

        case 'heal':
          this.renderer.log(`💚 ${aName} +${r.value} HP`, 'heal');
          this.renderer.float(`💚 +${r.value}`, aSide, 'heal');
          SFX.play('heal');
          if(r.overhealDmg > 0){
            this.renderer.log(`💫 Переизбыток → ${r.overhealDmg} урона ${dName}!`, 'crit');
            setTimeout(()=>this.renderer.float(`💫 —${r.overhealDmg}`, dSide, 'damage'), 350);
            SFX.play('damage');
          }
          if(r.revived) this._ensureUndying(dSide);
          break;

        case 'mana':
          this.renderer.log(`💙 ${aName} +${r.value} маны`, 'mana');
          this.renderer.float(`💙 +${r.value}`, aSide, 'mana');
          SFX.play('mana');
          if(r.maxManaBonus > 0){
            this.renderer.log(`🌀 Переполнение: макс. мана +${r.maxManaBonus}`, 'mana');
          }
          break;

        case 'armor':
          this.renderer.log(`🛡️ ${aName} +${r.value} брони`, 'armor');
          this.renderer.float(`🛡️ +${r.value}`, aSide, 'armor');
          SFX.play('armor');
          break;
      }
    }
  }

  _noteAngelEnd(char){
    if(!char?._angelEnded) return;
    char._angelEnded = false;
    this.renderer.log(`👼 ${char.name} возвращает прежний облик`, 'skill');
  }

  _endGame(playerWon){
    if(this._battleEnded) return;
    this._battleEnded = true;
    if(this.player?.angelActive) this.player.leaveAngelForm();
    if(this.ai?.angelActive) this.ai.leaveAngelForm();
    this._clearAutoTurnTimer();
    this.animating = false; this.playerTurn = false;
    const loserSide = playerWon ? 'ai' : 'player';
    this.renderer.log(playerWon ? '⚔️ Враг повержен!' : '💀 Герой пал в бою…', playerWon?'player':'ai');
    SFX.play(playerWon ? 'victory' : 'defeat');
    this._showDeathState(loserSide);
    this._deathTimeout = setTimeout(()=>{
      this._hideDeathState(loserSide);
      if(this.mode === 'survival') this._finishSurvivalFight(playerWon);
      else this.renderer.showGameOver(playerWon, this.turnCount);
    }, 5000);
  }

  _finishSurvivalFight(playerWon){
    if(this._survivalFightSettled || this._survivalRunOver) return;
    this._survivalFightSettled = true;
    const total = this._survivalQueue?.length || 0;
    if(playerWon) this._survivalCleared += 1;
    const finished = !playerWon || this._survivalCleared >= total;
    if(finished){
      this._survivalRunOver = true;
      this._recordSurvivalBest(this._survivalCleared, total, this._selectedClass);
      this._renderAchievements();
    } else {
      this._survivalIndex += 1;
    }
    const hero = GC.CLASSES[this._selectedClass]?.name || '';
    const sub = finished
      ? (playerWon
        ? `${hero} прошёл выживание: ${this._survivalCleared}/${total}`
        : `${hero} выбыл. Пройдено ${this._survivalCleared}/${total}`)
      : `Пройдено ${this._survivalCleared}/${total}. HP и мана сохраняются.`;
    this.renderer.showGameOver(playerWon, this.turnCount, { sub, next: !finished });
  }

  restart(){
    if(this.mp){ this.mp.close(); this.mp = null; }
    this.renderer.hideGameOver();
    this._clearUndyingSequence();
    this._hideDeathState('player');
    this._hideDeathState('ai');
    clearTimeout(this._deathTimeout);
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this.mode   = 'ai';
    this.myRole = null;
    this.autoBattle = false;
    this._clearAutoTurnTimer();
    this.renderer = new UIRenderer(this);
    document.getElementById('app').style.display = 'none';
    document.querySelectorAll('.cs-card').forEach(c=>c.classList.remove('selected'));
    const btn = document.getElementById('cs-start-btn');
    if(btn) btn.disabled = true;
    this._showModeSelect();
  }

  exitToMenu(){
    if(this.mode === 'survival' && this._survivalQueue && this._survivalCleared > 0){
      this._recordSurvivalBest(this._survivalCleared, this._survivalQueue.length, this._selectedClass);
    }
    this._resetSurvivalRun();
    if(this.mp){ this.mp.close(); this.mp = null; }
    this.renderer.hideGameOver();
    this._clearUndyingSequence();
    this._hideDeathState('player');
    this._hideDeathState('ai');
    clearTimeout(this._deathTimeout);
    this._selectedClass = null;
    this._selectedEnemyClass = null;
    this._testPhase = 'player';
    this.mode   = 'ai';
    this.myRole = null;
    this.autoBattle = false;
    this._clearAutoTurnTimer();
    document.getElementById('app').style.display = 'none';
    this._showModeSelect();
  }

  _isPhoneBattle(){
    return window.matchMedia('(max-width: 920px), (max-height: 560px)').matches
      && window.matchMedia('(pointer: coarse)').matches;
  }

  _mobileBattleLayout(){
    if(!document.body.classList.contains('battle-active')) return false;
    return window.matchMedia('(orientation: landscape) and (max-height: 560px)').matches
      || window.matchMedia('(orientation: portrait) and (max-width: 920px)').matches;
  }

  _syncBattleDock(){
    const dock = document.getElementById('battle-dock');
    const slot = document.getElementById('battle-dock-skills');
    const header = document.querySelector('.game-header');
    const meta = document.getElementById('battle-meta');
    const back = document.getElementById('battle-back-btn');
    const turn = document.getElementById('turn-line');
    const auto = document.getElementById('auto-battle-btn');
    if(!dock || !slot || !header || !meta || !back || !turn || !auto) return;

    const mobile = this._mobileBattleLayout();
    const human = this._humanSide();
    if(human) this._dockSide = human;
    const dockSide = this._dockSide || 'player';

    slot.dataset.side = dockSide;
    for(const side of ['player', 'ai']){
      const home = document.querySelector(`#${side}-panel .skills-block`);
      if(!home) continue;
      const target = mobile && side === dockSide ? slot : home;
      for(const id of [`${side}-passives`, `${side}-skills`, `${side}-auras`]){
        const node = document.getElementById(id);
        if(node && node.parentElement !== target) target.appendChild(node);
      }
      home.classList.toggle('is-away', mobile && side === dockSide);
    }

    if(mobile){
      dock.hidden = false;
      meta.hidden = false;
      dock.appendChild(slot);
      dock.appendChild(auto);
      meta.appendChild(back);
      meta.appendChild(turn);
    }else{
      dock.hidden = true;
      meta.hidden = true;
      header.appendChild(back);
      header.appendChild(turn);
      header.appendChild(auto);
      document.querySelectorAll('.char-panel.is-flipped').forEach(panel => panel.classList.remove('is-flipped'));
    }
    document.body.classList.toggle('battle-dock-on', mobile);
  }

  _bindCardFlip(){
    if(this._flipBound) return;
    this._flipBound = true;
    document.addEventListener('click', (e) => {
      if(!this._mobileBattleLayout()) return;
      const btn = e.target.closest('.card-info-btn');
      if(btn){
        btn.closest('.char-panel')?.classList.toggle('is-flipped');
        return;
      }
      if(e.target.closest('.status-badge, .status-row, .skill-btn, .skill-btn-wrap, .passive-chip, .aura-block, button')) return;
      const panel = e.target.closest('.char-panel');
      if(!panel) return;
      if(panel.id === 'ai-panel' || panel.classList.contains('is-flipped')){
        panel.classList.toggle('is-flipped');
      }
    });
  }

  _fullscreenActive(){
    return !!(document.fullscreenElement || document.webkitFullscreenElement);
  }

  _syncFullscreenBtn(){
    const active = this._fullscreenActive();
    const label = active ? 'Обычный экран' : 'Полный экран';
    const modeBtn = document.getElementById('mode-fullscreen-btn');
    if(modeBtn){
      modeBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      modeBtn.setAttribute('aria-label', label);
    }
  }

  toggleFullscreen(){
    const root = document.documentElement;
    const active = this._fullscreenActive();
    const request = root.requestFullscreen || root.webkitRequestFullscreen;
    const exit = document.exitFullscreen || document.webkitExitFullscreen;
    const done = () => this._syncFullscreenBtn();
    try{
      if(active && exit){
        const result = exit.call(document);
        if(result && result.then) result.then(done).catch(done);
        else done();
        return;
      }
      if(!request){
        this._syncFullscreenBtn();
        return;
      }
      const result = request.call(root);
      if(result && result.then) result.then(done).catch(done);
      else setTimeout(done, 50);
    }catch(e){
      done();
    }
  }

  _bindFullscreen(){
    if(this._fullscreenBound) return;
    this._fullscreenBound = true;
    const sync = () => this._syncFullscreenBtn();
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('webkitfullscreenchange', sync);
    this._syncFullscreenBtn();
  }

  _enterBattleView(){
    document.body.classList.add('battle-active');
    const hint = document.getElementById('rotate-hint');
    if(hint) hint.hidden = true;
    this._bindMobileTips();
    this._bindBattleLayout();
    this._bindCardFlip();
    this._syncBattleDock();
  }

  _bindBattleLayout(){
    if(this._layoutBound) return;
    this._layoutBound = true;
    const sync = () => this._syncBattleDock();
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
  }

  _bindMobileTips(){
    if(this._tipsBound) return;
    this._tipsBound = true;
    let openHost = null;
    let castOnTap = false;
    const closeTips = () => {
      openHost = null;
      castOnTap = false;
      document.querySelectorAll('.battle-tip.is-portal').forEach(tip => {
        tip.classList.remove('is-portal');
        tip.style.removeProperty('--tip-left');
        tip.style.removeProperty('--tip-top');
        if(tip._home) tip._home.appendChild(tip);
      });
      document.querySelectorAll('.tip-open').forEach(el => el.classList.remove('tip-open'));
    };
    const openTip = (host) => {
      closeTips();
      openHost = host;
      host.classList.add('tip-open');
      const tip = host.querySelector('.battle-tip');
      if(tip){
        tip._home = host;
        tip.classList.add('is-portal');
        document.body.appendChild(tip);
      }
      this._placeMobileTip(host, tip);
    };
    document.addEventListener('pointerdown', (e) => {
      if(!document.body.classList.contains('battle-active')) return;
      if(!window.matchMedia('(pointer: coarse)').matches && !this._mobileBattleLayout()) return;
      const host = e.target.closest('.passive-chip, .skill-btn-wrap, .aura-side-wrap, .stun-badge, .guard-badge, .mana-shield-badge, .reflect-badge, .curse-badge, .plague-badge, .ignite-badge, .possess-badge, .karma-badge, .blind-badge, .angel-badge');
      if(!host){
        if(openHost) closeTips();
        return;
      }
      if(openHost === host && host.classList.contains('skill-btn-wrap')){
        const btn = host.querySelector('.skill-btn');
        castOnTap = !!(btn && !btn.disabled);
        if(!castOnTap) openTip(host);
        return;
      }
      if(openHost === host && host.classList.contains('aura-side-wrap')){
        const btn = host.querySelector('.aura-side');
        castOnTap = !!(btn && !btn.disabled);
        if(!castOnTap) openTip(host);
        return;
      }
      openTip(host);
      castOnTap = false;
    });
    document.addEventListener('click', (e) => {
      if(!document.body.classList.contains('battle-active')) return;
      if(!window.matchMedia('(pointer: coarse)').matches && !this._mobileBattleLayout()) return;
      const host = e.target.closest('.passive-chip, .skill-btn-wrap, .aura-side-wrap, .stun-badge, .guard-badge, .mana-shield-badge, .reflect-badge, .curse-badge, .plague-badge, .ignite-badge, .possess-badge, .karma-badge, .blind-badge, .angel-badge');
      if(!host) return;
      if(castOnTap && openHost === host){
        castOnTap = false;
        closeTips();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
    }, true);
  }

  _placeMobileTip(host, tip = host.querySelector('.battle-tip')){
    if(!tip) return;
    const rect = host.getBoundingClientRect();
    const tipW = Math.min(220, window.innerWidth - 16);
    const tipH = tip.offsetHeight || 72;
    let left = rect.left + rect.width / 2 - tipW / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tipW - 8));
    let top = rect.top - tipH - 8;
    if(top < 8) top = Math.min(window.innerHeight - tipH - 8, rect.bottom + 8);
    tip.style.setProperty('--tip-left', `${Math.round(left)}px`);
    tip.style.setProperty('--tip-top', `${Math.round(top)}px`);
  }

  _leaveBattleView(){
    document.body.classList.remove('battle-active');
    this._dockSide = 'player';
    document.querySelectorAll('.char-panel.is-flipped').forEach(panel => panel.classList.remove('is-flipped'));
    this._syncBattleDock();
    const hint = document.getElementById('rotate-hint');
    if(hint) hint.hidden = true;
    if(screen.orientation && screen.orientation.unlock){
      try{ screen.orientation.unlock(); }catch(e){}
    }
  }

  _showDeathState(side){
    const panel = document.getElementById(`${side}-panel`);
    if(!panel) return;
    panel.classList.add('dying');
  }

  _hideDeathState(side){
    const panel = document.getElementById(`${side}-panel`);
    if(!panel) return;
    panel.classList.remove('dying');
  }

  _showReviveState(side, durationMs = 2000, label = '⚡ ВОСКРЕСЕНИЕ'){
    const panel = document.getElementById(`${side}-panel`);
    if(!panel) return;
    panel.classList.remove('dying');
    panel.dataset.reviveLabel = label;
    panel.classList.add('reviving');
    setTimeout(()=>{
      panel.classList.remove('reviving');
      delete panel.dataset.reviveLabel;
    }, durationMs);
  }
}

/* ── Bootstrap ──────────────────────────────────── */
let game;
window.addEventListener('DOMContentLoaded', ()=>{
  game = new Game();
  document.addEventListener('dragstart', (e) => {
    if(e.target && e.target.closest && e.target.closest('img')) e.preventDefault();
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault());
});