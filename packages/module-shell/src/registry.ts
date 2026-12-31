/** Internal technical registry; neither the design prototype nor a dynamic plugin loader. */
export interface ModuleDefinition {
  readonly id: string;
  readonly title: string;
  readonly target: 'technical' | 'mvp' | 'later';
  readonly available: boolean;
  readonly switchable: boolean;
}
export const CORE_ID = 'core';
export const DEMO_ID = 'synthetic-demo';
export const MODULES: readonly ModuleDefinition[] = Object.freeze([
  { id: CORE_ID, title: 'Systemkern', target: 'technical', available: true, switchable: false },
  { id: DEMO_ID, title: 'Synthetisches Testmodul', target: 'technical', available: true, switchable: true },
  { id: 'portfolio', title: 'Bildungsportfolio', target: 'mvp', available: false, switchable: false },
  { id: 'learning-structure', title: 'Lernstruktur', target: 'mvp', available: false, switchable: false },
  { id: 'exams', title: 'Prüfungen', target: 'mvp', available: false, switchable: false },
  { id: 'tasks', title: 'Einfache Aufgaben', target: 'mvp', available: false, switchable: false },
  { id: 'roadmap', title: 'Roadmap', target: 'later', available: false, switchable: false },
  { id: 'advanced-cards', title: 'Erweiterte Lernkarten', target: 'later', available: false, switchable: false },
  { id: 'sync', title: 'Gerätesynchronisierung', target: 'later', available: false, switchable: false },
].map(entry => Object.freeze(entry as ModuleDefinition)));

export interface FlagValue { readonly moduleId: string; readonly enabled: boolean }
export function canSwitch(id: string): boolean {
  return MODULES.some(entry => entry.id === id && entry.available && entry.switchable);
}
export function effectiveEnabled(id: string, flags: readonly FlagValue[]): boolean {
  const entry = MODULES.find(candidate => candidate.id === id);
  if (!entry?.available) return false;
  if (!entry.switchable) return true;
  const matching = flags.filter(flag => flag.moduleId === id);
  if (!matching.length) return true; // new synthetic configuration only
  return matching.length === 1 && matching[0].enabled === true;
}
