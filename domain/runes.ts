// Riot Data Dragon 16.24.1, zh_CN/runesReforged.json. Paths are relative to perk-images/Styles.
type Rune = readonly [name: string, icon: string];
export const primaryIcons: Record<number, Rune> = {
  8112: ["电刑", "Domination/Electrocute/Electrocute"],
  8128: ["黑暗收割", "Domination/DarkHarvest/DarkHarvest"],
  9923: ["丛刃", "Domination/HailOfBlades/HailOfBlades"],
  8351: ["冰川增幅", "Inspiration/GlacialAugment/GlacialAugment"],
  8360: ["启封的秘籍", "Inspiration/UnsealedSpellbook/UnsealedSpellbook"],
  8369: ["先攻", "Inspiration/FirstStrike/FirstStrike"],
  8005: ["强攻", "Precision/PressTheAttack/PressTheAttack"],
  8008: ["致命节奏", "Precision/LethalTempo/LethalTempoTemp"],
  8021: ["迅捷步法", "Precision/FleetFootwork/FleetFootwork"],
  8010: ["征服者", "Precision/Conqueror/Conqueror"],
  8437: ["不灭之握", "Resolve/GraspOfTheUndying/GraspOfTheUndying"],
  8439: ["余震", "Resolve/VeteranAftershock/VeteranAftershock"],
  8465: ["守护者", "Resolve/Guardian/Guardian"],
  8214: ["召唤艾黎", "Sorcery/SummonAery/SummonAery"],
  8229: ["奥术彗星", "Sorcery/ArcaneComet/ArcaneComet"],
  8230: ["风暴掠袭者的狂涌", "Sorcery/PhaseRush/StormraidersSurgeRuneIcon2"],
  8992: ["冥火之触", "Sorcery/DeathfireTouch/DEATHFIRE_TOUCH_KEYSTONE"],
};
export const secondaryIcons: Record<number, Rune> = {
  8100: ["主宰", "7200_Domination"],
  8300: ["启迪", "7203_Whimsy"],
  8000: ["精密", "7201_Precision"],
  8400: ["坚决", "7204_Resolve"],
  8200: ["巫术", "7202_Sorcery"],
};
export type RuneChoice = { keystone?: number; secondaryStyle?: number };
