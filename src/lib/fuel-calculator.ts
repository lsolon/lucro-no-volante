import { Entry, Category } from '../types';
import { parseEntryDate } from './utils';

export interface EmptyTankCycle {
  hasCycle: boolean;
  isFirstEmptyTank: boolean;
  previousEmptyTank?: Entry;
  firstEmptyTank?: Entry;
  kmRodados: number;
  startKm: number;
  endKm: number;
  combustivelConsumido: number;
  valorConsumido: number;
  mediaConsumo: number;
  custoPorKm: number;
  combustivel: string;
  startDate: string;
  endDate: string;
  diasCiclo: number;
  intermediateRefuelingsCount: number;
  unit: string;
  totalEmptyTanksInCycle?: number;
  totalRefuelingsCount?: number;
  /**
   * true quando o ciclo foi descartado porque contém um abastecimento marcado
   * como "Viagem pessoal". Ele não entra em médias, custo por km nem autonomia.
   */
  excluidoViagemPessoal?: boolean;
}

// Campos mínimos de um lançamento para calcular o ciclo (aceita Entry ou a prévia do formulário)
type CycleInput = {
  id?: string;
  data: string;
  createdAt?: string;
  km?: number;
  quantidade?: number;
  valor?: number;
  combustivel?: string;
  tanqueVazio?: boolean;
  viagemPessoal?: boolean;
  categoriaId?: string;
};

export function isFuelCategory(category?: Category, categoriaId?: string, categories: Category[] = []): boolean {
  if (category) {
    const nome = category.nome.toLowerCase().trim();
    return nome === 'abastecimento' || nome === 'combustível' || nome === 'combustivel';
  }
  if (categoriaId) {
    const cat = categories.find(c => c.id === categoriaId);
    if (cat) return isFuelCategory(cat);
    // Standard default ID for Abastecimento is '1'
    return categoriaId === '1';
  }
  return false;
}

/**
 * Filtra e ordena todos os lançamentos de abastecimento cronologicamente
 */
export function getSortedFuelEntries(entries: Entry[], categories: Category[] = []): Entry[] {
  return entries
    .filter(e => {
      const isFuel = isFuelCategory(undefined, e.categoriaId, categories) || e.combustivel || e.quantidade || e.tanqueVazio;
      return isFuel && e.km && e.km > 0;
    })
    .sort((a, b) => {
      const dateA = a.data.replace(/-/g, '/') + ' ' + (a.createdAt?.split(' ')[1] || '00:00:00');
      const dateB = b.data.replace(/-/g, '/') + ' ' + (b.createdAt?.split(' ')[1] || '00:00:00');
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return (a.km || 0) - (b.km || 0);
    });
}

/**
 * Calcula o ciclo de consumo e quilometragem entre um tanque vazio e outro.
 */
export function calculateEmptyTankCycle(
  current: CycleInput,
  allEntries: Entry[],
  categories: Category[] = [],
  presortedFuelEntries?: Entry[]
): EmptyTankCycle {
  const emptyResult: EmptyTankCycle = {
    hasCycle: false,
    isFirstEmptyTank: !!current.tanqueVazio,
    kmRodados: 0,
    startKm: 0,
    endKm: current.km || 0,
    combustivelConsumido: 0,
    valorConsumido: 0,
    mediaConsumo: 0,
    custoPorKm: 0,
    combustivel: current.combustivel || 'Combustível',
    startDate: current.data,
    endDate: current.data,
    diasCiclo: 0,
    intermediateRefuelingsCount: 0,
    unit: current.combustivel?.toLowerCase().includes('gnv') ? 'm³' : 'L'
  };

  if (!current.km || current.km <= 0) {
    return emptyResult;
  }

  const sortedFuelEntries = presortedFuelEntries ?? getSortedFuelEntries(allEntries, categories);

  // Considera apenas lançamentos cronologicamente anteriores ao lançamento atual
  const currentDateStr = current.data.replace(/-/g, '/') + ' ' + (current.createdAt?.split(' ')[1] || '23:59:59');
  
  const previousEntries = sortedFuelEntries.filter(e => {
    if (current.id && e.id === current.id) return false;
    const eDateStr = e.data.replace(/-/g, '/') + ' ' + (e.createdAt?.split(' ')[1] || '00:00:00');
    if (eDateStr !== currentDateStr) {
      return eDateStr < currentDateStr;
    }
    return (e.km || 0) < (current.km || 0);
  });

  if (previousEntries.length === 0) {
    return { ...emptyResult, isFirstEmptyTank: true };
  }

  // Encontra o último abastecimento que foi marcado com tanqueVazio = true
  const prevEmptyTankIndex = previousEntries.map(e => e.tanqueVazio).lastIndexOf(true);

  if (prevEmptyTankIndex === -1) {
    // Não houve nenhum abastecimento com tanque vazio antes deste
    return { ...emptyResult, isFirstEmptyTank: true };
  }

  const prevEmptyTank = previousEntries[prevEmptyTankIndex];
  const startKm = prevEmptyTank.km || 0;
  const endKm = current.km || 0;
  const kmRodados = endKm - startKm;

  if (kmRodados <= 0) {
    return { ...emptyResult, isFirstEmptyTank: false };
  }

  // Abastecimentos que compuseram o ciclo (do prevEmptyTank até antes do atual)
  const cycleEntries = previousEntries.slice(prevEmptyTankIndex);

  // Viagem pessoal: o ciclo inteiro fica fora da média e do custo por km.
  // (Tirar só o abastecimento não adianta, pois os km do hodômetro continuariam na conta.)
  if (current.viagemPessoal || cycleEntries.some(e => e.viagemPessoal)) {
    return { ...emptyResult, isFirstEmptyTank: false, excluidoViagemPessoal: true };
  }

  let combustivelConsumido = 0;
  let valorConsumido = 0;
  let intermediateCount = 0;

  cycleEntries.forEach((entry, idx) => {
    if (idx > 0) intermediateCount++;
    combustivelConsumido += entry.quantidade || 0;
    valorConsumido += entry.valor || 0;
  });

  const combustivel = prevEmptyTank.combustivel || current.combustivel || 'Combustível';
  const unit = combustivel.toLowerCase().includes('gnv') ? 'm³' : 'L';

  const mediaConsumo = combustivelConsumido > 0 ? kmRodados / combustivelConsumido : 0;
  const custoPorKm = kmRodados > 0 ? valorConsumido / kmRodados : 0;

  const startDateParsed = parseEntryDate(prevEmptyTank.data);
  const endDateParsed = parseEntryDate(current.data);
  const diffTime = Math.abs(endDateParsed.getTime() - startDateParsed.getTime());
  const diasCiclo = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)));

  return {
    hasCycle: true,
    isFirstEmptyTank: false,
    previousEmptyTank: prevEmptyTank,
    kmRodados,
    startKm,
    endKm,
    combustivelConsumido,
    valorConsumido,
    mediaConsumo,
    custoPorKm,
    combustivel,
    startDate: prevEmptyTank.data,
    endDate: current.data,
    diasCiclo,
    intermediateRefuelingsCount: intermediateCount,
    unit,
    totalEmptyTanksInCycle: 2,
    totalRefuelingsCount: cycleEntries.length
  };
}

/**
 * Calcula o ciclo completo acumulado desde a PRIMEIRA vez que foi marcado
 * abastecimento com tanque vazio até o abastecimento atual/mais recente.
 */
export function calculateCumulativeEmptyTankCycle(
  current: CycleInput,
  allEntries: Entry[],
  categories: Category[] = []
): EmptyTankCycle {
  const emptyResult: EmptyTankCycle = {
    hasCycle: false,
    isFirstEmptyTank: !!current.tanqueVazio,
    kmRodados: 0,
    startKm: 0,
    endKm: current.km || 0,
    combustivelConsumido: 0,
    valorConsumido: 0,
    mediaConsumo: 0,
    custoPorKm: 0,
    combustivel: current.combustivel || 'Combustível',
    startDate: current.data,
    endDate: current.data,
    diasCiclo: 0,
    intermediateRefuelingsCount: 0,
    unit: current.combustivel?.toLowerCase().includes('gnv') ? 'm³' : 'L'
  };

  if (!current.km || current.km <= 0) {
    return emptyResult;
  }

  const sortedFuelEntries = getSortedFuelEntries(allEntries, categories);

  const currentDateStr = current.data.replace(/-/g, '/') + ' ' + (current.createdAt?.split(' ')[1] || '23:59:59');
  
  const previousEntries = sortedFuelEntries.filter(e => {
    if (current.id && e.id === current.id) return false;
    const eDateStr = e.data.replace(/-/g, '/') + ' ' + (e.createdAt?.split(' ')[1] || '00:00:00');
    if (eDateStr !== currentDateStr) {
      return eDateStr < currentDateStr;
    }
    return (e.km || 0) < (current.km || 0);
  });

  if (previousEntries.length === 0) {
    return { ...emptyResult, isFirstEmptyTank: true };
  }

  // Encontra o PRIMEIRO abastecimento que foi marcado com tanqueVazio = true
  const firstEmptyTankIndex = previousEntries.findIndex(e => e.tanqueVazio);

  if (firstEmptyTankIndex === -1) {
    return { ...emptyResult, isFirstEmptyTank: true };
  }

  const firstEmptyTank = previousEntries[firstEmptyTankIndex];
  const startKm = firstEmptyTank.km || 0;
  const endKm = current.km || 0;
  const kmRodados = endKm - startKm;

  if (kmRodados <= 0) {
    return { ...emptyResult, isFirstEmptyTank: false };
  }

  // Todos os abastecimentos desde o primeiro tanque vazio até antes do atual
  const cycleEntries = previousEntries.slice(firstEmptyTankIndex);

  // Viagem pessoal no meio do caminho: soma só os ciclos limpos (sem viagem pessoal),
  // em vez de usar o trecho corrido do hodômetro.
  if (current.viagemPessoal || cycleEntries.some(e => e.viagemPessoal)) {
    if (current.viagemPessoal) {
      return { ...emptyResult, isFirstEmptyTank: false, excluidoViagemPessoal: true };
    }

    const tanksAfterFirst = cycleEntries.slice(1).filter(e => e.tanqueVazio);
    const cleanCycles: EmptyTankCycle[] = [];
    [...tanksAfterFirst, current].forEach(tank => {
      const c = calculateEmptyTankCycle(tank, allEntries, categories, sortedFuelEntries);
      if (c.hasCycle) cleanCycles.push(c);
    });

    if (cleanCycles.length === 0) {
      return { ...emptyResult, isFirstEmptyTank: false, excluidoViagemPessoal: true };
    }

    const cleanKm = cleanCycles.reduce((acc, c) => acc + c.kmRodados, 0);
    const cleanFuel = cleanCycles.reduce((acc, c) => acc + c.combustivelConsumido, 0);
    const cleanValue = cleanCycles.reduce((acc, c) => acc + c.valorConsumido, 0);
    const cleanRefuels = cleanCycles.reduce((acc, c) => acc + (c.totalRefuelingsCount || 0), 0);
    const cleanDays = cleanCycles.reduce((acc, c) => acc + c.diasCiclo, 0);
    const firstClean = cleanCycles[0];
    const cleanFuelType = firstClean.combustivel || current.combustivel || 'Combustível';

    return {
      hasCycle: true,
      isFirstEmptyTank: false,
      previousEmptyTank: firstClean.previousEmptyTank,
      firstEmptyTank: firstClean.previousEmptyTank,
      kmRodados: cleanKm,
      startKm: firstClean.startKm,
      endKm,
      combustivelConsumido: cleanFuel,
      valorConsumido: cleanValue,
      mediaConsumo: cleanFuel > 0 ? cleanKm / cleanFuel : 0,
      custoPorKm: cleanKm > 0 ? cleanValue / cleanKm : 0,
      combustivel: cleanFuelType,
      startDate: firstClean.startDate,
      endDate: current.data,
      diasCiclo: Math.max(1, cleanDays),
      intermediateRefuelingsCount: Math.max(0, cleanRefuels - 1),
      unit: cleanFuelType.toLowerCase().includes('gnv') ? 'm³' : 'L',
      totalEmptyTanksInCycle: cleanCycles.length + 1,
      totalRefuelingsCount: cleanRefuels
    };
  }

  let combustivelConsumido = 0;
  let valorConsumido = 0;
  let intermediateCount = 0;

  cycleEntries.forEach((entry, idx) => {
    if (idx > 0) intermediateCount++;
    combustivelConsumido += entry.quantidade || 0;
    valorConsumido += entry.valor || 0;
  });

  const combustivel = firstEmptyTank.combustivel || current.combustivel || 'Combustível';
  const unit = combustivel.toLowerCase().includes('gnv') ? 'm³' : 'L';

  const mediaConsumo = combustivelConsumido > 0 ? kmRodados / combustivelConsumido : 0;
  const custoPorKm = kmRodados > 0 ? valorConsumido / kmRodados : 0;

  const startDateParsed = parseEntryDate(firstEmptyTank.data);
  const endDateParsed = parseEntryDate(current.data);
  const diffTime = Math.abs(endDateParsed.getTime() - startDateParsed.getTime());
  const diasCiclo = Math.max(1, Math.round(diffTime / (1000 * 60 * 60 * 24)));

  const emptyTanksCount = cycleEntries.filter(e => e.tanqueVazio).length + 1; // +1 para o atual

  return {
    hasCycle: true,
    isFirstEmptyTank: false,
    previousEmptyTank: firstEmptyTank,
    firstEmptyTank,
    kmRodados,
    startKm,
    endKm,
    combustivelConsumido,
    valorConsumido,
    mediaConsumo,
    custoPorKm,
    combustivel,
    startDate: firstEmptyTank.data,
    endDate: current.data,
    diasCiclo,
    intermediateRefuelingsCount: intermediateCount,
    unit,
    totalEmptyTanksInCycle: emptyTanksCount,
    totalRefuelingsCount: cycleEntries.length
  };
}

export interface EmptyTankDualView {
  hasCycles: boolean;
  totalEmptyTanks: number;
  totalCyclesCompleted: number;
  isSingleCycle: boolean;
  firstEmptyTank?: Entry;
  latestEmptyTank?: Entry;
  penultimateEmptyTank?: Entry;
  // 1- Ciclo completo entre o 1º tanque vazio e o mais recente
  globalCycle: EmptyTankCycle;
  // 2- Ciclo mais recente entre os 2 últimos abastecimentos com tanque vazio
  recentCycle: EmptyTankCycle;
}

/**
 * Retorna as duas visões de cálculo do ciclo de tanque vazio:
 * 1- O ciclo completo entre a primeira vez que foi marcado até o mais recente
 * 2- O ciclo mais recente entre os dois abastecimentos mais recentes
 */
export function getEmptyTankDualView(
  allEntries: Entry[],
  categories: Category[] = []
): EmptyTankDualView {
  const sortedFuelEntries = getSortedFuelEntries(allEntries, categories);
  const emptyTanks = sortedFuelEntries.filter(e => e.tanqueVazio);

  const fallbackEmpty = (entry?: Entry): EmptyTankCycle => ({
    hasCycle: false,
    isFirstEmptyTank: !!entry,
    kmRodados: 0,
    startKm: entry?.km || 0,
    endKm: entry?.km || 0,
    combustivelConsumido: 0,
    valorConsumido: 0,
    mediaConsumo: 0,
    custoPorKm: 0,
    combustivel: entry?.combustivel || 'Combustível',
    startDate: entry?.data || '',
    endDate: entry?.data || '',
    diasCiclo: 0,
    intermediateRefuelingsCount: 0,
    unit: 'L'
  });

  if (emptyTanks.length < 2) {
    const isFirst = emptyTanks.length === 1;
    const base = fallbackEmpty(emptyTanks[0]);
    return {
      hasCycles: false,
      totalEmptyTanks: emptyTanks.length,
      totalCyclesCompleted: 0,
      isSingleCycle: false,
      firstEmptyTank: emptyTanks[0],
      latestEmptyTank: emptyTanks[0],
      globalCycle: base,
      recentCycle: base
    };
  }

  const firstEmptyTank = emptyTanks[0];

  // Ciclo de cada tanque vazio (do segundo em diante). Os que passam por
  // "Viagem pessoal" vêm marcados como excluídos e ficam de fora.
  const cycleByTank = emptyTanks.map((tank, i) =>
    i === 0 ? null : calculateEmptyTankCycle(tank, allEntries, categories, sortedFuelEntries)
  );
  const excludedCount = cycleByTank.filter(c => c?.excluidoViagemPessoal).length;

  // O ciclo "recente" é o do último tanque vazio que não passou por viagem pessoal
  let latestIndex = -1;
  for (let i = emptyTanks.length - 1; i >= 1; i--) {
    if (!cycleByTank[i]?.excluidoViagemPessoal) {
      latestIndex = i;
      break;
    }
  }

  const totalCycles = emptyTanks.length - 1 - excludedCount;

  if (latestIndex === -1) {
    // Todos os ciclos passam por viagem pessoal: nada para mostrar ainda
    const base = fallbackEmpty(emptyTanks[emptyTanks.length - 1]);
    return {
      hasCycles: false,
      totalEmptyTanks: emptyTanks.length,
      totalCyclesCompleted: 0,
      isSingleCycle: false,
      firstEmptyTank,
      latestEmptyTank: emptyTanks[emptyTanks.length - 1],
      globalCycle: base,
      recentCycle: base
    };
  }

  const latestEmptyTank = emptyTanks[latestIndex];
  const penultimateEmptyTank = emptyTanks[latestIndex - 1];

  const recentCycle = cycleByTank[latestIndex] as EmptyTankCycle;
  const globalCycle = calculateCumulativeEmptyTankCycle(latestEmptyTank, allEntries, categories);

  const isSingleCycle = totalCycles === 1;

  return {
    hasCycles: recentCycle.hasCycle || globalCycle.hasCycle,
    totalEmptyTanks: emptyTanks.length,
    totalCyclesCompleted: totalCycles,
    isSingleCycle,
    firstEmptyTank,
    latestEmptyTank,
    penultimateEmptyTank,
    recentCycle,
    globalCycle
  };
}

/**
 * Obtém todos os ciclos de tanque vazio concluídos no histórico
 */
export function getAllEmptyTankCycles(entries: Entry[], categories: Category[] = []): {
  cycles: (EmptyTankCycle & { entryId: string })[];
  totalKmRodados: number;
  totalCombustivelConsumido: number;
  totalValorConsumido: number;
  mediaGeralConsumo: number;
  custoMedioPorKm: number;
  mediasPorCombustivel: Record<string, { media: number; totalKm: number; totalLitros: number; custoKm: number }>;
} {
  const sortedFuelEntries = getSortedFuelEntries(entries, categories);
  const cycles: (EmptyTankCycle & { entryId: string })[] = [];

  sortedFuelEntries.forEach(entry => {
    if (entry.tanqueVazio) {
      const cycle = calculateEmptyTankCycle(entry, entries, categories, sortedFuelEntries);
      if (cycle.hasCycle) {
        cycles.push({
          ...cycle,
          entryId: entry.id
        });
      }
    }
  });

  let totalKmRodados = 0;
  let totalCombustivelConsumido = 0;
  let totalValorConsumido = 0;
  const mediasPorCombustivel: Record<string, { media: number; totalKm: number; totalLitros: number; custoKm: number; totalValor: number }> = {};

  cycles.forEach(c => {
    totalKmRodados += c.kmRodados;
    totalCombustivelConsumido += c.combustivelConsumido;
    totalValorConsumido += c.valorConsumido;

    const fuelKey = c.combustivel || 'Outro';
    if (!mediasPorCombustivel[fuelKey]) {
      mediasPorCombustivel[fuelKey] = { media: 0, totalKm: 0, totalLitros: 0, custoKm: 0, totalValor: 0 };
    }
    mediasPorCombustivel[fuelKey].totalKm += c.kmRodados;
    mediasPorCombustivel[fuelKey].totalLitros += c.combustivelConsumido;
    mediasPorCombustivel[fuelKey].totalValor += c.valorConsumido;
  });

  Object.keys(mediasPorCombustivel).forEach(key => {
    const item = mediasPorCombustivel[key];
    item.media = item.totalLitros > 0 ? item.totalKm / item.totalLitros : 0;
    item.custoKm = item.totalKm > 0 ? item.totalValor / item.totalKm : 0;
  });

  const mediaGeralConsumo = totalCombustivelConsumido > 0 ? totalKmRodados / totalCombustivelConsumido : 0;
  const custoMedioPorKm = totalKmRodados > 0 ? totalValorConsumido / totalKmRodados : 0;

  return {
    cycles,
    totalKmRodados,
    totalCombustivelConsumido,
    totalValorConsumido,
    mediaGeralConsumo,
    custoMedioPorKm,
    mediasPorCombustivel
  };
}

/**
 * Cache do Histórico: calcula UMA vez (ordenação dos abastecimentos, ciclo de
 * cada tanque vazio e médias por combustível). Deve ser chamado dentro de um
 * useMemo no App, para sobreviver à troca de abas.
 */
export interface HistoryFuelCache {
  cyclesByEntryId: Record<string, EmptyTankCycle>;
  averages: FuelAverages;
  /**
   * Autonomia estimada "congelada" de cada abastecimento: calculada com a média
   * que já existia NA DATA daquele lançamento (só ciclos concluídos antes dele).
   * Lançamentos novos não alteram o valor exibido nos antigos.
   */
  rangeByEntryId: Record<string, RangeEstimate | null>;
}

function fuelEntryTimeKey(e: { data: string; createdAt?: string }): string {
  return e.data.replace(/-/g, '/') + ' ' + (e.createdAt?.split(' ')[1] || '00:00:00');
}

export function buildHistoryFuelCache(entries: Entry[], categories: Category[] = []): HistoryFuelCache {
  const all = getAllEmptyTankCycles(entries, categories);
  const cyclesByEntryId: Record<string, EmptyTankCycle> = {};
  all.cycles.forEach(c => {
    cyclesByEntryId[c.entryId] = c;
  });

  // Ciclos em ordem cronológica, cada um com a "hora" em que foi concluído
  const entryById = new Map(entries.map(e => [e.id, e] as const));
  const timedCycles = all.cycles
    .map(c => {
      const end = entryById.get(c.entryId);
      return end ? { cycle: c, key: fuelEntryTimeKey(end) } : null;
    })
    .filter((x): x is { cycle: (typeof all.cycles)[number]; key: string } => !!x)
    .sort((a, b) => a.key.localeCompare(b.key));

  // Abastecimentos que exibem autonomia, também em ordem cronológica
  const refuels = entries
    .filter(e => e.quantidade && e.quantidade > 0 && e.combustivel)
    .map(e => ({ entry: e, key: fuelEntryTimeKey(e) }))
    .sort((a, b) => a.key.localeCompare(b.key));

  const rangeByEntryId: Record<string, RangeEstimate | null> = {};
  const running: Record<string, { totalKm: number; totalLitros: number }> = {};
  let ci = 0;

  refuels.forEach(({ entry, key }) => {
    // Soma só os ciclos concluídos ANTES deste lançamento
    while (ci < timedCycles.length && timedCycles[ci].key < key) {
      const c = timedCycles[ci].cycle;
      const fuelKey = c.combustivel || 'Outro';
      if (!running[fuelKey]) running[fuelKey] = { totalKm: 0, totalLitros: 0 };
      running[fuelKey].totalKm += c.kmRodados;
      running[fuelKey].totalLitros += c.combustivelConsumido;
      ci++;
    }
    const asOf: FuelAverages = {};
    Object.keys(running).forEach(k => {
      const r = running[k];
      asOf[k] = {
        media: r.totalLitros > 0 ? r.totalKm / r.totalLitros : 0,
        totalKm: r.totalKm,
        totalLitros: r.totalLitros,
        custoKm: 0
      };
    });
    rangeByEntryId[entry.id] = entry.viagemPessoal
      ? null
      : estimateRangeFromAverages(entry.quantidade as number, entry.combustivel, asOf);
  });

  return { cyclesByEntryId, averages: all.mediasPorCombustivel, rangeByEntryId };
}

export interface RangeEstimate {
  autonomiaKm: number;
  mediaConsumo: number;
  unit: string;
  combustivel: string;
  baseKm: number;
  ciclosUsados: number;
}

export type FuelAverages = ReturnType<typeof getAllEmptyTankCycles>['mediasPorCombustivel'];

/**
 * Calcula uma única vez as médias reais por combustível (km por L ou m³).
 * Use com useMemo e passe o resultado para estimateRangeFromAverages.
 */
export function getFuelAverages(entries: Entry[], categories: Category[] = []): FuelAverages {
  return getAllEmptyTankCycles(entries, categories).mediasPorCombustivel;
}

/**
 * Estima quantos km dá para rodar com a quantidade abastecida, usando médias
 * já calculadas. Retorna null se ainda não houver média para o combustível.
 */
export function estimateRangeFromAverages(
  quantidade: number,
  combustivel: string | undefined,
  averages: FuelAverages
): RangeEstimate | null {
  if (!quantidade || quantidade <= 0 || !combustivel) return null;
  const key = Object.keys(averages).find(
    k => k.toLowerCase().trim() === combustivel.toLowerCase().trim()
  );
  if (!key) return null;
  const media = averages[key].media;
  if (!media || media <= 0) return null;
  return {
    autonomiaKm: quantidade * media,
    mediaConsumo: media,
    unit: combustivel.toLowerCase().includes('gnv') ? 'm³' : 'L',
    combustivel,
    baseKm: averages[key].totalKm,
    ciclosUsados: 0
  };
}

/**
 * Versão de conveniência (calcula as médias na hora). Não use dentro de listas.
 */
export function estimateRangeKm(
  quantidade: number,
  combustivel: string | undefined,
  entries: Entry[],
  categories: Category[] = []
): RangeEstimate | null {
  if (!quantidade || quantidade <= 0 || !combustivel) return null;
  const { cycles, mediasPorCombustivel } = getAllEmptyTankCycles(entries, categories);
  const est = estimateRangeFromAverages(quantidade, combustivel, mediasPorCombustivel);
  if (!est) return null;
  return {
    ...est,
    ciclosUsados: cycles.filter(c => c.combustivel?.toLowerCase().trim() === combustivel.toLowerCase().trim()).length
  };
}
