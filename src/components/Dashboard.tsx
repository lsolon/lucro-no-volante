import { useMemo, ReactNode, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { format, startOfMonth, endOfMonth, isWithinInterval } from 'date-fns';
import {
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  CheckCircle2, 
  AlertCircle,
  Target,
  Fuel,
  Car,
  ChevronRight,
  Info,
  Share2,
  Sparkles,
  PlusCircle,
  X,
  History,
  Zap,
  Layers
} from 'lucide-react';
import { cn, parseEntryDate, formatNumberBR, formatDateBR } from '../lib/utils';
import { Entry, FixedCost, MaintenanceInterval, PrivateRide } from '../types';
import { getCategoryStyle } from '../lib/category-styles';
import { getAllEmptyTankCycles, getEmptyTankDualView } from '../lib/fuel-calculator';
import PWAInstallButton from './PWAInstallButton';

interface DashboardProps {
  totals: {
    earnings: number;
    expenses: number;
    totalFixedCosts: number;
    balance: number;
    progress: number;
    balanceToPay: number;
    dailyExpenses: number;
    todayEarnings: number;
    todayExpenses: number;
    paidFixedCostsDetails: { item: string; valor: number; data: string }[];
    paidFixedCostsSum: number;
    paidFixedCostsTotal?: number;
    unpaidFixedCosts: string[];
    fixedCostPaymentIds: string[];
    personalTripExpenses?: number;
  };
  fixedCosts: FixedCost[];
  nextOilChange: number | null;
  currentKm: number;
  targetKm: number;
  workDaysPerMonth?: number;
  maintenanceIntervals: MaintenanceInterval[];
  entries: Entry[];
  categories: { id: string; nome: string }[];
  earningCategories: { id: string; nome: string }[];
  onViewMaintenance: () => void;
  onOpenAIStudio: () => void;
  onOpenEntryModal?: () => void;
  isAdmin?: boolean;
  uniqueVisitors?: number;
  email?: string;
  privateRides?: PrivateRide[];
  onViewAgenda?: () => void;
}

export default function Dashboard({ 
  totals, 
  fixedCosts, 
  nextOilChange, 
  currentKm, 
  targetKm,
  workDaysPerMonth = 22,
  maintenanceIntervals,
  entries,
  categories,
  onViewMaintenance,
  onOpenAIStudio,
  onOpenEntryModal,
  isAdmin,
  uniqueVisitors,
  email,
  earningCategories
}: DashboardProps) {
  const [showDetails, setShowDetails] = useState(false);
  const [showBurdenDetails, setShowBurdenDetails] = useState(false);
  const [showPaidDetails, setShowPaidDetails] = useState(false);
  const [modalType, setModalType] = useState<'ganhos' | 'despesas' | null>(null);
  const [taxResult, setTaxResult] = useState<string | null>(null);
  const currentMonthStr = format(new Date(), 'yyyy-MM');
  const currentMonthAlt = format(new Date(), 'yyyy/MM');
  const isNewUser = fixedCosts.length === 0 && entries.length === 0;
  
  const detailsList = useMemo(() => {
    if (!modalType) return [];
    const filtered = entries.filter(e => {
        if (e.viagemPessoal) return false;
        const entryDateInfo = parseEntryDate(e.data);
        const start = startOfMonth(new Date());
        const end = endOfMonth(new Date());
        const isCurrentMonth = isWithinInterval(entryDateInfo, { start, end });
        const isExpense = e.tipo === 'Despesa';
        const isEarning = e.tipo === 'Ganhos';
        
        if (modalType === 'ganhos') return isCurrentMonth && isEarning;
        
        // For 'despesas', filter out entries that are identified as fixed cost payments
        if (modalType === 'despesas') {
            return isCurrentMonth && isExpense && !totals.fixedCostPaymentIds.includes(e.id);
        }
        
        return false;
    });
    
    const grouped = filtered.reduce((acc, curr) => {
        if (modalType === 'ganhos' && curr.ganhos) {
            Object.entries(curr.ganhos).forEach(([id, valor]) => {
                const catName = earningCategories.find(c => c.id === id)?.nome || 'Outros Ganhos';
                acc[catName] = (acc[catName] || 0) + valor;
            });
        } else {
            const cat = categories.find(c => c.id === curr.categoriaId)?.nome || (curr.tipo === 'Ganhos' ? 'Outros Ganhos' : 'Outros');
            acc[cat] = (acc[cat] || 0) + curr.valor;
        }
        return acc;
    }, {} as Record<string, number>);
    
    return Object.entries(grouped)
      .map(([name, total]) => ({ name, total }))
      .sort((a, b) => b.total - a.total);
  }, [entries, modalType, currentMonthAlt, categories]);
  
  const activeFixedCosts = useMemo(() => {
    return fixedCosts.filter(fc => {
      const start = fc.dataInicio || '0000-00';
      const end = fc.dataFim || '9999-12';
      return currentMonthStr >= start && currentMonthStr <= end;
    });
  }, [fixedCosts, currentMonthStr]);

  const fixedCostDetails = useMemo(() => {
    let savings = 0;
    const pending: { item: string; valor: number }[] = [];

    activeFixedCosts.forEach(fc => {
      const payments = totals.paidFixedCostsDetails.filter(p => p.item.toLowerCase() === fc.item.toLowerCase());
      const paidSum = payments.reduce((acc, p) => acc + p.valor, 0);
      
      // Se não há nenhum pagamento nesse item, ele está 100% pendente
      if (payments.length === 0) {
        pending.push({ item: fc.item, valor: fc.valorMensal });
      } else {
        // Se já foi pago algo mas pagou menos, o restante é considerado economia/desconto
        const diff = fc.valorMensal - paidSum;
        if (diff > 0) {
          savings += diff;
        }
      }
    });

    return { pending, savings };
  }, [activeFixedCosts, totals.paidFixedCostsDetails]);

  const totalPendingFixedCosts = useMemo(() => {
    return fixedCostDetails.pending.reduce((acc, p) => acc + p.valor, 0);
  }, [fixedCostDetails]);

  const currentMonthEntries = useMemo(() => {
    const start = startOfMonth(new Date());
    const end = endOfMonth(new Date());
    return entries.filter(e => {
      if (e.viagemPessoal) return false;
      const date = parseEntryDate(e.data);
      return isWithinInterval(date, { start, end });
    });
  }, [entries]);

  const workedDays = useMemo(() => {
    return new Set(
      currentMonthEntries.filter(e => e.tipo === 'Ganhos').map(e => e.data)
    ).size;
  }, [currentMonthEntries]);

  const dailyGoalData = useMemo(() => {
    const daysInWorkMonth = Math.min(31, Math.max(1, workDaysPerMonth || 22));
    
    // (total de custos fixos do mês ÷ workDaysPerMonth)
    const fixedPerDay = (totals.totalFixedCosts || 0) / daysInWorkMonth;
    
    // média de despesas de rua por dia trabalhado no mês (despesas de rua do mês ÷ número de dias com lançamento de ganho no mês; se ainda não houver dia trabalhado, use 0)
    const avgStreetExpensesPerDay = workedDays > 0 ? ((totals.dailyExpenses || 0) / workedDays) : 0;
    
    // Custo base por dia trabalhado (sem a margem)
    const baseCostPerDay = fixedPerDay + avgStreetExpensesPerDay;
    
    // Margem 10%
    const margin10 = baseCostPerDay * 0.10;
    
    // Meta diária = custo base + 10%
    const target = baseCostPerDay + margin10;
    
    const remainingToday = Math.max(0, target - totals.todayEarnings);
    const percentToday = target > 0 ? (totals.todayEarnings / target) * 100 : 0;
    const todayProfit = totals.todayEarnings - totals.todayExpenses;

    // Se o lucro real do mês estiver negativo
    const isNegativeBalance = totals.balance < 0;
    const deficitMonth = isNegativeBalance ? Math.abs(totals.balance) : 0;
    const remainingWorkDays = Math.max(1, daysInWorkMonth - workedDays);
    const deficitPerDay = deficitMonth / remainingWorkDays;

    return { 
      target, 
      remainingToday, 
      percentToday, 
      fixedPerDay, 
      avgStreetExpensesPerDay,
      baseCostPerDay,
      margin10,
      todayExpenses: totals.todayExpenses, 
      todayProfit,
      isNegativeBalance,
      deficitMonth,
      remainingWorkDays,
      deficitPerDay,
      daysInWorkMonth,
      workedDays
    };
  }, [totals.totalFixedCosts, totals.dailyExpenses, totals.todayEarnings, totals.todayExpenses, totals.balance, workDaysPerMonth, workedDays]);

  const dailyWorkBurden = useMemo(() => {
    return {
      burden: dailyGoalData.baseCostPerDay,
      days: workedDays,
      fixedPerDay: dailyGoalData.fixedPerDay,
      avgStreetExpensesPerDay: dailyGoalData.avgStreetExpensesPerDay,
      workDays: dailyGoalData.daysInWorkMonth
    };
  }, [dailyGoalData, workedDays]);

  const statusMessage = useMemo(() => {
    if (totals.progress >= 100) {
      return { 
        text: "Lucro real liberado!", 
        icon: <CheckCircle2 className="text-emerald-500" /> 
      };
    }
    
    if (totals.unpaidFixedCosts && totals.unpaidFixedCosts.length > 0) {
      return {
        text: `Pendentes: ${totals.unpaidFixedCosts.join(', ')}`,
        icon: <AlertCircle className="text-amber-500" />
      };
    }
    
    return { 
      text: "Pagando despesas de rua...", 
      icon: <AlertCircle className="text-amber-500" /> 
    };
  }, [totals.progress, totals.unpaidFixedCosts]);

  const oilStatus = useMemo(() => {
    if (!nextOilChange) return null;
    const remaining = nextOilChange - currentKm;
    const percent = Math.max(0, Math.min(100, (remaining / 10000) * 100));
    return { remaining, percent };
  }, [nextOilChange, currentKm]);

  const kmProgress = useMemo(() => {
    if (!targetKm || targetKm <= 0) return null;
    const percent = Math.min(100, (currentKm / targetKm) * 100);
    return { percent };
  }, [currentKm, targetKm]);

  const [emptyTankViewMode, setEmptyTankViewMode] = useState<'recente' | 'completo'>('recente');

  const fuelCyclesSummary = useMemo(() => {
    return getAllEmptyTankCycles(entries, categories as any);
  }, [entries, categories]);

  const emptyTankDual = useMemo(() => {
    return getEmptyTankDualView(entries, categories as any);
  }, [entries, categories]);

  const maintenanceStatus = useMemo(() => {
    return maintenanceIntervals.map(interval => {
      const hasInterval = Boolean(interval.intervaloKm && interval.intervaloKm > 0);

      // Find the last entry for this maintenance item
      const lastEntry = entries.find(e => {
        const cat = categories.find(c => c.id === e.categoriaId);
        const name = cat?.nome.toLowerCase() || '';
        const itemName = interval.item.toLowerCase();
        
        // Match by category name or if the item is "Troca de Óleo" match "Troca de oleo"
        if (itemName.includes('óleo') || itemName.includes('oleo')) {
          return (name === 'troca de oleo' || name === 'troca de óleo') && e.km;
        }
        
        return name.includes(itemName) && e.km;
      });

      if (!hasInterval) {
        return { ...interval, remaining: null, percent: 0, lastKm: lastEntry?.km || null, noInterval: true };
      }

      if (!lastEntry || !lastEntry.km) return { ...interval, remaining: null, percent: 0, lastKm: null, noInterval: false };

      const nextChange = lastEntry.km + interval.intervaloKm;
      const remaining = nextChange - currentKm;
      const percent = Math.max(0, Math.min(100, (remaining / interval.intervaloKm) * 100));
      
      return { ...interval, remaining, percent, lastKm: lastEntry.km, noInterval: false };
    });
  }, [maintenanceIntervals, entries, categories, currentKm]);

  const maintenanceSummary = useMemo(() => {
    const critical = maintenanceStatus.filter(item => !item.noInterval && item.remaining !== null && item.remaining < 500).length;
    const warning = maintenanceStatus.filter(item => item.noInterval || (item.remaining !== null && item.remaining >= 500 && item.remaining < 1500)).length;
    return { critical, warning };
  }, [maintenanceStatus]);

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  };

  const [copiedLink, setCopiedLink] = useState(false);

  const handleShare = async () => {
    const shareData = {
      title: 'LucroNoVolante',
      text: 'Estou usando o LucroNoVolante para gerir meus ganhos como motorista. Recomendo!',
      url: window.location.origin
    };

    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.origin);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch (err) {
      console.error('Erro ao compartilhar:', err);
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Card for New Users */}
      {isNewUser && (
        <div className="bg-gradient-to-r from-blue-600 to-blue-800 text-white p-6 rounded-3xl shadow-xl shadow-blue-900/40 border border-blue-400/20">
          <div className="flex items-center gap-4 mb-4">
            <div className="p-3 bg-white/20 rounded-2xl">
              <Sparkles className="text-white size-7" />
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tight text-black">Bem-vindo ao LucroNoVolante!</h2>
              <p className="text-blue-100 text-sm opacity-90">Vamos configurar seu painel para começar a lucrar mais.</p>
            </div>
          </div>
          <div className="space-y-3 mb-6 text-sm text-blue-50">
            <p className="flex items-center gap-2"><PlusCircle size={16} /> 1. Configure seus <span className="font-bold underline">Custos Fixos</span> no menu de configurações.</p>
            <p className="flex items-center gap-2"><PlusCircle size={16} /> 2. Faça seus primeiros <span className="font-bold underline">lançamentos de ganhos e gastos</span>.</p>
          </div>
        </div>
      )}
      
      {/* Share App & Marketing Buttons */}
      <div className={cn("grid gap-3", isAdmin ? "grid-cols-2" : "grid-cols-1")}>
        <button 
          onClick={handleShare}
          className="py-4 bg-white text-[#0047AB] rounded-3xl font-bold flex items-center justify-center gap-3 shadow-lg shadow-black/20 active:scale-95 transition-all cursor-pointer"
        >
          <Share2 size={18} className="text-blue-600" />
          {copiedLink ? 'Link copiado!' : 'Indicar App'}
        </button>
        {isAdmin && (
          <button 
            onClick={onOpenAIStudio}
            className="py-4 bg-blue-600 text-white rounded-3xl font-bold flex items-center justify-center gap-3 shadow-lg shadow-blue-900/40 active:scale-95 transition-all cursor-pointer"
          >
            <Sparkles size={18} className="text-blue-200" />
            Criar Propaganda
          </button>
        )}
      </div>

      {/* Autonomia & Consumo Real (Tanque Vazio) - BEM NO TOPO ANTES DA META DIÁRIA */}
      <div id="consumo-real-tanque-vazio" className="bg-gradient-to-br from-amber-500/20 via-slate-900/60 to-slate-900/80 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-amber-500/40 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/25 text-amber-400 rounded-2xl border border-amber-500/40 shadow-sm shadow-amber-500/20">
              <Fuel size={24} />
            </div>
            <div>
              <h3 className="font-bold text-white text-base flex items-center gap-2">
                Consumo Real (Tanque Vazio)
              </h3>
              <p className="text-xs text-amber-200/90 font-medium">Medição real entre um tanque vazio e outro</p>
            </div>
          </div>
          <span className="text-[10px] font-black text-amber-300 bg-amber-500/20 px-2.5 py-1 rounded-xl border border-amber-500/40 uppercase tracking-wider">
            {emptyTankDual.hasCycles 
              ? `${emptyTankDual.totalCyclesCompleted} ${emptyTankDual.totalCyclesCompleted === 1 ? 'Ciclo Concluído' : 'Ciclos Concluídos'}`
              : emptyTankDual.totalEmptyTanks === 1 
                ? '1º Marco Zero Registrado' 
                : 'Novo Recurso'}
          </span>
        </div>

        {/* SELETOR INTERATIVO EM ABAS (SEMPRE PRESENTE) */}
        <div className="grid grid-cols-2 gap-2 p-1.5 bg-black/40 rounded-2xl border border-white/10">
          <button
            type="button"
            onClick={() => setEmptyTankViewMode('completo')}
            className={cn(
              "py-2.5 px-3 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-0.5 text-center cursor-pointer",
              emptyTankViewMode === 'completo'
                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 ring-2 ring-amber-400" 
                : "text-slate-300 hover:text-white hover:bg-white/5"
            )}
          >
            <span className="flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
              <History size={13} className={emptyTankViewMode === 'completo' ? "text-slate-950" : "text-amber-400"} />
              1. Ciclo Completo (Geral)
            </span>
            <span className={cn("text-[9px] font-semibold", emptyTankViewMode === 'completo' ? "text-slate-900" : "text-slate-400")}>
              Do 1º tanque vazio ao mais recente
            </span>
          </button>

          <button
            type="button"
            onClick={() => setEmptyTankViewMode('recente')}
            className={cn(
              "py-2.5 px-3 rounded-xl text-xs font-black transition-all flex flex-col items-center justify-center gap-0.5 text-center cursor-pointer",
              emptyTankViewMode === 'recente'
                ? "bg-amber-500 text-slate-950 shadow-md shadow-amber-500/30 ring-2 ring-amber-400" 
                : "text-slate-300 hover:text-white hover:bg-white/5"
            )}
          >
            <span className="flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
              <Zap size={13} className={emptyTankViewMode === 'recente' ? "text-slate-950" : "text-amber-400"} />
              2. Ciclo Mais Recente
            </span>
            <span className={cn("text-[9px] font-semibold", emptyTankViewMode === 'recente' ? "text-slate-900" : "text-slate-400")}>
              Entre os 2 abastecimentos mais recentes
            </span>
          </button>
        </div>

        {/* CONTEÚDO DAS ABAS */}
        {(() => {
          const isRecent = emptyTankViewMode === 'recente';
          const activeCycle = isRecent ? emptyTankDual.recentCycle : emptyTankDual.globalCycle;

          if (emptyTankDual.hasCycles) {
            return (
              <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3">
                <div className="flex flex-wrap justify-between items-center gap-1.5 text-xs">
                  <span className="font-black text-amber-300 uppercase tracking-wider text-[11px] flex items-center gap-1">
                    {!isRecent ? '📊 1. Ciclo Completo Acumulado' : '⚡ 2. Ciclo Mais Recente'} ({activeCycle.combustivel})
                  </span>
                  <span className="text-amber-200/90 font-medium text-[11px] bg-white/5 px-2 py-0.5 rounded-lg border border-white/10">
                    {formatDateBR(activeCycle.startDate)} ➔ {formatDateBR(activeCycle.endDate)} ({activeCycle.diasCiclo} {activeCycle.diasCiclo === 1 ? 'dia' : 'dias'})
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-1">
                  <div className="p-2.5 bg-white/5 rounded-xl border border-white/5">
                    <p className="text-[9px] font-bold text-slate-300 uppercase tracking-wider">Km Rodados</p>
                    <p className="text-base sm:text-lg font-black text-white">+{formatNumberBR(activeCycle.kmRodados)} km</p>
                    <p className="text-[9px] text-amber-200/80 font-medium mt-0.5">{formatNumberBR(activeCycle.startKm)} km ➔ {formatNumberBR(activeCycle.endKm)} km</p>
                  </div>
                  <div className="p-2.5 bg-white/5 rounded-xl border border-white/5">
                    <p className="text-[9px] font-bold text-slate-300 uppercase tracking-wider">Consumo Real</p>
                    <p className="text-base sm:text-lg font-black text-amber-400">{formatNumberBR(activeCycle.mediaConsumo, 2)} <span className="text-[10px] text-slate-300">km/{activeCycle.unit}</span></p>
                    <p className="text-[9px] text-amber-200/80 font-medium mt-0.5">medido na bomba</p>
                  </div>
                  <div className="p-2.5 bg-white/5 rounded-xl border border-white/5">
                    <p className="text-[9px] font-bold text-slate-300 uppercase tracking-wider">Custo / Km</p>
                    <p className="text-base sm:text-lg font-black text-emerald-400">{formatCurrency(activeCycle.custoPorKm)}</p>
                    <p className="text-[9px] text-emerald-200/80 font-medium mt-0.5">por km percorrido</p>
                  </div>
                  <div className="p-2.5 bg-white/5 rounded-xl border border-white/5">
                    <p className="text-[9px] font-bold text-slate-300 uppercase tracking-wider">Combustível</p>
                    <p className="text-base sm:text-lg font-black text-white">{formatNumberBR(activeCycle.combustivelConsumido, 2)} {activeCycle.unit}</p>
                    <p className="text-[9px] text-slate-300 font-medium mt-0.5">Gasto: {formatCurrency(activeCycle.valorConsumido)}</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200/90 font-medium">
                  {isRecent ? (
                    <span>
                      1. Ciclo Completo Geral: <b className="text-white">+{formatNumberBR(emptyTankDual.globalCycle.kmRodados)} km</b> • Média: <b className="text-amber-300">{formatNumberBR(emptyTankDual.globalCycle.mediaConsumo, 2)} km/{emptyTankDual.globalCycle.unit}</b>
                    </span>
                  ) : (
                    <span>
                      2. Ciclo Mais Recente: <b className="text-white">+{formatNumberBR(emptyTankDual.recentCycle.kmRodados)} km</b> • Média: <b className="text-amber-300">{formatNumberBR(emptyTankDual.recentCycle.mediaConsumo, 2)} km/{emptyTankDual.recentCycle.unit}</b>
                    </span>
                  )}
                  <span className="text-[11px] text-slate-300">
                    {emptyTankDual.isSingleCycle ? '1º Ciclo Concluído' : `${emptyTankDual.totalEmptyTanks} tanques vazios registrados`}
                  </span>
                </div>
              </div>
            );
          }

          if (emptyTankDual.totalEmptyTanks === 1) {
            return (
              <div className="bg-amber-500/10 border border-amber-400/30 rounded-2xl p-4 space-y-2.5 text-xs text-amber-200">
                <div className="flex items-center gap-2 font-bold text-amber-100">
                  <Info size={16} className="text-amber-400 shrink-0" />
                  <span>
                    {isRecent 
                      ? '⚡ 2. Ciclo Mais Recente (Aguardando fechamento do ciclo)' 
                      : '📊 1. Ciclo Completo Geral (Marco Zero Definido)'}
                  </span>
                </div>
                <p className="text-amber-200/90 leading-relaxed">
                  {isRecent ? (
                    <>Você já registrou o <b>1º Tanque Vazio</b> em <b>{emptyTankDual.firstEmptyTank?.data}</b> ({emptyTankDual.firstEmptyTank?.km} km). O cálculo do ciclo mais recente será fechado automaticamente no seu próximo abastecimento com a opção <b>Tanque Vazio (Reserva)</b> marcada!</>
                  ) : (
                    <>O ponto de partida do seu histórico foi registrado em <b>{emptyTankDual.firstEmptyTank?.data}</b> ({emptyTankDual.firstEmptyTank?.km} km). A partir do próximo tanque vazio, esta aba exibirá a média histórica acumulada de todos os seus ciclos.</>
                  )}
                </p>
                <div className="pt-2 flex items-center justify-between">
                  <span className="text-[11px] text-amber-300/80">Próximo passo: Abastecer e marcar Tanque Vazio</span>
                  {onOpenEntryModal && (
                    <button
                      type="button"
                      onClick={onOpenEntryModal}
                      className="px-3 py-1.5 bg-amber-500 text-slate-950 font-bold rounded-xl text-xs hover:bg-amber-400 transition-colors shadow-sm cursor-pointer"
                    >
                      + Novo Abastecimento
                    </button>
                  )}
                </div>
              </div>
            );
          }

          // Caso 0 tanques vazios registrados ainda
          return (
            <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3 text-xs text-amber-100">
              <div className="flex items-start gap-2.5">
                <Info size={18} className="text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white text-sm">
                    {isRecent 
                      ? '⚡ Como Funciona: 2. Ciclo Mais Recente' 
                      : '📊 Como Funciona: 1. Ciclo Completo (Geral)'}
                  </p>
                  <p className="text-amber-200/90 leading-relaxed text-[11px]">
                    {isRecent 
                      ? 'Calcula o rendimento exato e o custo por km percorrido entre os dois últimos abastecimentos que você marcou com Tanque Vazio (Reserva).'
                      : 'Calcula a média real acumulada de todo o histórico, medindo desde a primeira vez que você marcou Tanque Vazio até o abastecimento mais recente.'}
                  </p>
                </div>
              </div>

              <div className="p-3 bg-black/20 rounded-xl border border-white/5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] text-slate-300">
                  Para começar, basta marcar a opção <b>"Tanque Vazio (Reserva)"</b> ao abastecer.
                </span>
                {onOpenEntryModal && (
                  <button
                    type="button"
                    onClick={onOpenEntryModal}
                    className="px-3 py-1.5 bg-amber-500 text-slate-950 font-black rounded-xl text-xs hover:bg-amber-400 transition-colors shrink-0 shadow-sm cursor-pointer"
                  >
                    + Registrar Abastecimento
                  </button>
                )}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Daily Goal Card (Prominent) */}
      <div className="bg-white/10 backdrop-blur-md p-6 rounded-3xl shadow-xl border border-white/10 overflow-hidden relative">
        <div className="absolute top-0 right-0 p-8 opacity-5">
          <Target size={120} className="text-white" />
        </div>
        
        <div className="relative z-10">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-white rounded-2xl shadow-lg shadow-blue-900/20">
                <Target className="text-blue-600 size-5" />
              </div>
              <div>
                <h3 className="font-black text-white text-lg tracking-tight">Meta Diária</h3>
                <p className="text-[10px] font-black text-blue-200 uppercase tracking-[0.15em] opacity-80">Custo Fixo + Gastos + 10% Lucro</p>
              </div>
            </div>
            <div className="text-right">
              <span className={cn(
                "text-xs font-black px-3 py-1 rounded-full",
                dailyGoalData.percentToday >= 100 ? "bg-emerald-500/20 text-emerald-300" : "bg-blue-500/20 text-blue-300"
              )}>
                {dailyGoalData.percentToday.toFixed(0)}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-6 mb-4">
            <div>
              <p className="text-[10px] font-black text-blue-200 uppercase tracking-[0.15em] mb-1 opacity-70">Ganhos de Hoje</p>
              <p className="text-2xl font-black text-white tracking-tighter">
                {formatCurrency(totals.todayEarnings)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black text-blue-200 uppercase tracking-[0.15em] mb-1 opacity-70">Meta Sugerida</p>
              <p className="text-2xl font-black text-blue-300 tracking-tighter">
                {formatCurrency(dailyGoalData.target)}
              </p>
            </div>
          </div>

          <div className="mb-6 p-4 bg-white/5 rounded-3xl border border-white/10 flex justify-between items-center">
            <div>
              <p className={cn(
                "text-[10px] font-black uppercase tracking-[0.15em] mb-0.5",
                dailyGoalData.todayProfit >= 0 ? "text-emerald-400" : "text-rose-400"
              )}>
                {dailyGoalData.todayProfit >= 0 ? "Lucro do Dia" : "Falta para sair do prejuízo"}
              </p>
              <p className={cn(
                "text-2xl font-black tracking-tighter leading-none",
                dailyGoalData.todayProfit >= 0 ? "text-emerald-400" : "text-rose-400"
              )}>
                {formatCurrency(Math.abs(dailyGoalData.todayProfit))}
              </p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-black text-blue-200 uppercase tracking-[0.15em] mb-0.5 opacity-70">Gasto Real</p>
              <p className="text-lg font-black text-white leading-none">
                {formatCurrency(totals.todayExpenses)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="h-4 bg-white/5 rounded-full overflow-hidden border border-white/10 p-0.5">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: `${Math.min(100, dailyGoalData.percentToday)}%` }}
                className={cn(
                  "h-full rounded-full shadow-sm transition-all duration-1000",
                  dailyGoalData.percentToday >= 100 ? "bg-emerald-400" : "bg-blue-400"
                )}
              />
            </div>
            
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              <p className="text-[10px] font-bold text-blue-100">
                {dailyGoalData.remainingToday > 0 
                  ? `Faltam ${formatCurrency(dailyGoalData.remainingToday)} para bater a meta`
                  : "🎉 Meta diária atingida! Tudo agora é lucro real!"}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <span className="text-[9px] font-bold text-blue-200 bg-white/10 px-2 py-0.5 rounded-lg border border-white/10">Fixo/dia: {formatCurrency(dailyGoalData.fixedPerDay)}</span>
                <span className="text-[9px] font-bold text-blue-200 bg-white/10 px-2 py-0.5 rounded-lg border border-white/10">Média de gastos/dia: {formatCurrency(dailyGoalData.avgStreetExpensesPerDay)}</span>
                <span className="text-[9px] font-bold text-blue-200 bg-white/10 px-2 py-0.5 rounded-lg border border-white/10">Margem 10%: {formatCurrency(dailyGoalData.margin10)}</span>
              </div>
            </div>

            {dailyGoalData.isNegativeBalance && (
              <div className="p-3 bg-rose-500/20 border border-rose-400/40 rounded-2xl text-xs text-rose-100 flex items-start gap-2">
                <AlertCircle className="size-4 shrink-0 text-rose-300 mt-0.5" />
                <div>
                  <span className="font-bold">Para fechar o mês no zero:</span> faltam {formatCurrency(dailyGoalData.deficitMonth)} — cerca de {formatCurrency(dailyGoalData.deficitPerDay)} por dia ({dailyGoalData.remainingWorkDays} {dailyGoalData.remainingWorkDays === 1 ? 'dia restante' : 'dias restantes'}).
                </div>
              </div>
            )}

            <p className="text-[10px] text-blue-200/80 leading-relaxed italic pt-1">
              * Meta diária = (total de custos fixos do mês ÷ {dailyGoalData.daysInWorkMonth} dias) + média de despesas de rua por dia trabalhado no mês + 10% de margem.
            </p>
          </div>
        </div>
      </div>

      <PWAInstallButton />

      {/* Status Card */}
      <div className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-blue-500/20 rounded-2xl">
            <Target className="text-blue-600 size-5" />
          </div>
          <h3 className="font-bold text-white">Status do Objetivo</h3>
        </div>
        
        <div className="flex flex-col gap-2 p-4 bg-white/5 rounded-2xl border border-white/5">
          <div className="flex items-center gap-3">
            {statusMessage.icon}
            <span className="font-bold text-white tracking-tight">{statusMessage.text}</span>
          </div>

          <div className="text-[11px] font-medium space-y-1">
             {fixedCostDetails.pending.map((p, idx) => (
                <div key={`p-${idx}`} className="flex justify-between">
                  <span className="text-blue-300">{p.item}</span>
                  <span className="text-white font-bold">{formatCurrency(p.valor)}</span>
                </div>
             ))}
             {fixedCostDetails.savings > 0 && (
                <div className="flex justify-between pt-1 border-t border-white/10">
                  <span className="text-emerald-400 font-bold">Valor economizado</span>
                  <span className="text-emerald-400 font-bold">{formatCurrency(fixedCostDetails.savings)}</span>
                </div>
             )}
          </div>
        </div>

        <div className="mt-6 space-y-2">
          <div className="flex justify-between text-xs font-bold text-blue-200 uppercase tracking-wider">
            <span>Progresso da Quitação</span>
            <span>{formatCurrency(totals.earnings)} / {formatCurrency(totals.totalFixedCosts + totals.dailyExpenses)} ({totals.progress.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%)</span>
          </div>
          <div className="h-4 bg-white/5 rounded-full overflow-hidden border border-white/10 p-0.5">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${totals.progress}%` }}
              className={cn(
                "h-full rounded-full shadow-sm",
                totals.progress < 100 ? "bg-blue-400" : "bg-emerald-400"
              )}
            />
          </div>
          <div className="flex justify-between text-[10px] text-blue-300 pt-2 border-t border-white/5">
             <span>Custo fixo pendente: {formatCurrency(totalPendingFixedCosts)}</span>
             <span>Despesas de rua: {formatCurrency(totals.dailyExpenses)}</span>
          </div>
          {(totals.personalTripExpenses || 0) > 0 && (
            <div className="text-[10px] text-violet-300 pt-2 text-right">
              Viagens pessoais (fora do lucro): {formatCurrency(totals.personalTripExpenses || 0)}
            </div>
          )}
        </div>
      </div>

      {/* Maintenance Summary Card */}
      <div 
        onClick={onViewMaintenance}
        className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10 cursor-pointer hover:border-white/20 transition-all active:scale-[0.98]"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-500/20 rounded-2xl">
              <Fuel className="text-blue-600 size-5" />
            </div>
            <h3 className="font-bold text-white">Manutenção e Revisão</h3>
          </div>
          <ChevronRight size={20} className="text-white/30" />
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className={cn(
            "p-4 rounded-2xl border flex flex-col gap-1",
            maintenanceSummary.critical > 0 ? "bg-rose-500/20 border-rose-500/30" : "bg-white/5 border-white/5"
          )}>
            <span className={cn(
              "text-2xl font-black",
              maintenanceSummary.critical > 0 ? "text-rose-400" : "text-white/30"
            )}>
              {maintenanceSummary.critical}
            </span>
            <span className="text-[10px] font-bold text-blue-200 uppercase tracking-wider">Críticos</span>
          </div>
          <div className={cn(
            "p-4 rounded-2xl border flex flex-col gap-1",
            maintenanceSummary.warning > 0 ? "bg-amber-500/20 border-amber-500/30" : "bg-white/5 border-white/5"
          )}>
            <span className={cn(
              "text-2xl font-black",
              maintenanceSummary.warning > 0 ? "text-amber-400" : "text-white/30"
            )}>
              {maintenanceSummary.warning}
            </span>
            <span className="text-[10px] font-bold text-blue-200 uppercase tracking-wider">Atenção</span>
          </div>
        </div>

        <p className="text-[10px] text-blue-200 mt-4 font-medium flex items-center gap-1">
          <Info size={12} /> Clique para ver o detalhamento completo de todos os itens.
        </p>
      </div>

      {/* Mileage Goal Status */}
      {targetKm > 0 && (
        <div className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-transparent rounded-2xl">
                <img 
                  src="/logo.webp" 
                  alt="Logo" 
                  className="size-6 rounded-lg"
                />
              </div>
              <h3 className="font-bold text-white">Meta de Quilometragem</h3>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-black text-blue-300 uppercase bg-blue-500/20 px-2 py-1 rounded-lg">
                {formatNumberBR(kmProgress?.percent, 1)}%
              </span>
            </div>
          </div>
          
          <div className="flex justify-between items-end mb-2">
            <div>
              <p className="text-[10px] font-black text-blue-200 uppercase tracking-[0.15em] mb-1 opacity-70">Progresso</p>
              <p className="text-2xl font-black text-white tracking-tight">
                {formatNumberBR(currentKm)} <span className="text-sm text-blue-300 font-black">/ {formatNumberBR(targetKm)} km</span>
              </p>
            </div>
          </div>

          <div className="h-3 bg-white/5 rounded-full overflow-hidden border border-white/10 p-0.5">
            <motion.div 
              initial={{ width: 0 }}
              animate={{ width: `${kmProgress?.percent}%` }}
              className="h-full rounded-full shadow-sm bg-blue-400"
            />
          </div>
          <p className="text-[10px] text-blue-200 mt-2 font-medium">
            {currentKm >= targetKm 
              ? "🎉 Meta de quilometragem atingida!" 
              : `Faltam ${formatNumberBR(targetKm - currentKm)} km para atingir sua meta mensal.`}
          </p>
        </div>
      )}

      {/* Main Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard 
          title="Ganhos Brutos" 
          value={formatCurrency(totals.earnings)} 
          icon={<TrendingUp className="text-emerald-400" />}
          color="emerald"
          onClick={() => setModalType('ganhos')}
        />
        <StatCard 
          title="Despesas Rua" 
          value={formatCurrency(totals.dailyExpenses)} 
          icon={<TrendingDown className="text-rose-400" />}
          color="rose"
          onClick={() => setModalType('despesas')}
        />
      </div>

      {/* Ainda a pagar no mês Card */}
      <div className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-rose-500/10 rounded-xl">
              <TrendingDown className="text-rose-400 size-5" />
            </div>
            <div>
              <h3 className="font-bold text-white">Ainda a pagar no mês</h3>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => setShowDetails(!showDetails)}
              className="p-2 hover:bg-white/10 rounded-full transition-colors"
            >
               <Info className={cn("text-white/50 size-5", showDetails && "text-white")} />
            </button>
            <span className="text-lg font-black text-rose-400">{formatCurrency(totals.balanceToPay)}</span>
          </div>
        </div>

        <div className="pt-2 border-t border-white/10 space-y-1 text-xs">
          <div className="flex justify-between text-blue-100 font-medium">
            <span>Total do mês:</span>
            <span className="font-bold">{formatCurrency((totals.totalFixedCosts || 0) + (totals.dailyExpenses || 0))}</span>
          </div>
          <div className="flex justify-between text-blue-200">
            <span>Já pago:</span>
            <span className="font-bold text-emerald-300">{formatCurrency(((totals.paidFixedCostsTotal ?? totals.paidFixedCostsSum) || 0) + (totals.dailyExpenses || 0))}</span>
          </div>
        </div>
        
        {showDetails && totals.paidFixedCostsDetails && (
          <div className="mt-4 pt-4 border-t border-white/10 space-y-4">
            <div className="space-y-1">
              <div className="flex justify-between text-xs text-blue-200">
                <span>Total Custos Fixos:</span>
                <span>{formatCurrency(totals.totalFixedCosts)}</span>
              </div>
              <div className="flex justify-between text-xs text-blue-200">
                <span>Despesas Rua:</span>
                <span>{formatCurrency(totals.dailyExpenses)}</span>
              </div>
            </div>
            {totals.paidFixedCostsDetails.length > 0 && (
              <div>
                <p className="text-[10px] text-blue-200 font-black uppercase mb-2">Custos Fixos Pagos</p>
                <div className="space-y-1">
                  {totals.paidFixedCostsDetails.map((pf, idx) => (
                    <div key={`pf-${pf.item}-${pf.data}-${idx}`} className="flex justify-between text-xs text-emerald-400 font-medium">
                      <span>{pf.item} ({pf.data.replace(/\//g, '-')})</span>
                      <span>{formatCurrency(pf.valor)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {dailyWorkBurden !== null && (
        <div 
          className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10 cursor-pointer"
          onClick={() => setShowBurdenDetails(!showBurdenDetails)}
        >
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-emerald-500/10 rounded-xl">
                <Target className="text-emerald-400 size-5" />
              </div>
              <h3 className="font-bold text-white">Custo por dia trabalhado</h3>
            </div>
            <span className="text-lg font-black text-emerald-400">{formatCurrency(dailyWorkBurden.burden)}</span>
          </div>
          <p className="text-[10px] text-blue-200 font-medium leading-tight mb-2">
            Foram {dailyWorkBurden.days} dias trabalhados esse mês (base: {dailyWorkBurden.workDays} dias planejados).
          </p>
          
          {showBurdenDetails && (
            <div className="mt-3 p-3 bg-white/5 rounded-xl text-[10px] text-blue-100 font-mono space-y-1">
              <p className="font-bold text-white">Detalhes do cálculo:</p>
              <p>Custos Fixos / dia: {formatCurrency(dailyWorkBurden.fixedPerDay)} (Total {formatCurrency(totals.totalFixedCosts)} ÷ {dailyWorkBurden.workDays} dias)</p>
              <p>+ Média Despesas de Rua / dia: {formatCurrency(dailyWorkBurden.avgStreetExpensesPerDay)} ({formatCurrency(totals.dailyExpenses || 0)} ÷ {dailyWorkBurden.days} dias trabalhados)</p>
              <p>-------------------------</p>
              <p className="font-bold text-emerald-300">= Custo por dia trabalhado: {formatCurrency(dailyWorkBurden.burden)}</p>
            </div>
          )}

          <p className="text-[10px] text-blue-200 font-medium leading-tight opacity-70 italic mt-2">
            Clique para ver detalhes do cálculo.
          </p>
        </div>
      )}

      {/* Fixed Costs Summary */}
      <div className="bg-white/10 backdrop-blur-md p-5 rounded-3xl shadow-xl border border-white/10">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2 bg-white/5 rounded-xl">
            <Wallet className="text-blue-300 size-5" />
          </div>
          <h3 className="font-bold text-white">Custos Fixos do Mês</h3>
        </div>
        
        <div className="space-y-3">
          {activeFixedCosts.length > 0 ? (
            activeFixedCosts.map((cost, idx) => {
              const style = getCategoryStyle(cost.item);
              const isPaid = totals.paidFixedCostsDetails.some(p => p.item.toLowerCase() === cost.item.toLowerCase());
              return (
                <div key={`${cost.id}-${idx}`} className={cn("flex justify-between items-center text-sm p-2 rounded-xl", isPaid && "bg-emerald-900/20")}>
                  <div className="flex items-center gap-2">
                    <span className={cn("p-1.5 rounded-lg", "bg-white/5", "text-white")}>
                      {style.icon}
                    </span>
                    <span className={cn("font-medium", isPaid ? "text-emerald-300" : "text-blue-100")}>{cost.item}</span>
                  </div>
                  <span className={cn("font-bold", isPaid ? "text-emerald-400" : "text-white")}>{formatCurrency(cost.valorMensal)}</span>
                </div>
              );
            })
          ) : (
            <div className="bg-white/5 p-4 rounded-2xl border border-dashed border-white/10 text-center space-y-2">
              <p className="text-xs font-bold text-blue-200">Nenhum custo fixo cadastrado</p>
              <p className="text-[10px] text-blue-300 leading-tight">
                Cadastre seu Aluguel, Seguro e MEI para que possamos calcular seu lucro real.
              </p>
            </div>
          )}
          <div className="pt-3 border-t border-white/10 flex justify-between items-center">
            <span className="font-bold text-blue-100">Total Fixo</span>
            <span className="font-black text-white">{formatCurrency(totals.totalFixedCosts)}</span>
          </div>
          
          <button 
            onClick={() => setShowPaidDetails(!showPaidDetails)}
            className="w-full text-xs font-bold text-blue-300 hover:text-white flex items-center justify-center gap-1 pt-2"
          >
            {showPaidDetails ? 'Ocultar pagos' : 'Ver custos fixos já pagos'}
            <ChevronRight className={cn("size-4 transition-transform", showPaidDetails && "rotate-90")} />
          </button>
          
          <AnimatePresence>
            {showPaidDetails && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="space-y-2 pt-2 border-t border-white/10"
              >
                  {totals.paidFixedCostsDetails.map((pf, idx) => (
                    <div key={`paid-fc-${pf.item}-${idx}`} className="flex justify-between text-xs text-emerald-400 font-medium">
                      <span>{pf.item} ({pf.data.replace(/\//g, '-')})</span>
                      <span>{formatCurrency(pf.valor)}</span>
                    </div>
                  ))}
                  {totals.paidFixedCostsDetails.length === 0 && <p className="text-xs text-blue-300 text-center">Nenhum custo fixo pago este mês.</p>}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* IRPF 2026 Card */}
      <div className="bg-indigo-600 p-6 rounded-3xl shadow-2xl text-white cursor-pointer mb-6" onClick={() => setShowBurdenDetails(!showBurdenDetails)}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="font-bold text-lg">Carnê-Leão (IRPF 2026)</h3>
          <Info className={cn("text-white/50 size-5", showBurdenDetails && "text-white")} />
        </div>
        
        <div className="text-sm font-medium opacity-90 mb-4">
          {(() => {
            const base = totals.earnings * 0.6;
            const { tax, bracket } = base > 9000 ? { tax: 800, bracket: "27,5%" } 
                                : base > 7200 ? { tax: 330, bracket: "22,5%" } 
                                : base > 6000 ? { tax: 150, bracket: "15%" } 
                                : base > 5400 ? { tax: 60, bracket: "7,5%" } 
                                : { tax: 0, bracket: "0%" };
            return base > 5000 
              ? <span className="text-rose-200 font-bold">⚠️ Atenção: Alíquota {bracket} | Est. {formatCurrency(tax)}</span>
              : <span className="text-emerald-200 font-bold block">😊 Isento este mês. <span className="text-white/80 font-normal block text-[10px]">Aconselhável declarar rendimento.</span></span>;
          })()}
        </div>

        <div className="text-3xl font-black tracking-tighter">
          {formatCurrency(totals.earnings * 0.6)}
        </div>
        <p className="text-xs opacity-70 font-medium">Base Tributável (60% dos ganhos)</p>

        {showBurdenDetails && (
          <div className="mt-4 pt-4 border-t border-white/20 space-y-2 text-white text-xs">
            <div className="flex justify-between">
              <span>Ganhos Totais:</span>
              <span className="font-bold">{formatCurrency(totals.earnings)}</span>
            </div>
            {totals.earnings * 0.6 > 5000 && (
              <div className="mt-2 p-2 bg-rose-700/50 rounded-lg">
                <p className="font-bold">Ação próxima:</p>
                <p>Acesse o e-CAC e lance R$ {formatCurrency(totals.earnings * 0.6)}</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Net Profit Card */}
      <div className={cn(
        "p-6 rounded-3xl shadow-2xl text-white transition-colors duration-500",
        totals.balance >= 0 ? "bg-emerald-600 shadow-emerald-900/20" : "bg-rose-600 shadow-rose-900/20"
      )}>
        <div className="flex justify-between items-start mb-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest opacity-80 mb-1">Resultado do mês</p>
            <p className="text-[11px] opacity-80 font-medium mb-1">ganhos − despesas − todos os custos fixos do mês (pagos ou não)</p>
            <h2 className="text-4xl font-black tracking-tighter">
              {formatCurrency(totals.balance)}
            </h2>
          </div>
          <div className="text-right bg-white/20 backdrop-blur-md p-3 rounded-2xl border border-white/20">
            <p className="text-[9px] font-black uppercase tracking-wider opacity-90 mb-1">Meta Diária Sugerida</p>
            <p className="text-xl font-black">{formatCurrency(dailyGoalData.target)}</p>
            <p className="text-[8px] font-bold opacity-70 mt-1">Custo + 10% Margem</p>
          </div>
        </div>
        <p className="text-[10px] font-medium opacity-70 leading-tight">
          * Valor calculado subtraindo despesas de rua e todos os custos fixos dos ganhos brutos. 
          A meta diária considera seus custos fixos mensais divididos por {dailyGoalData.daysInWorkMonth} dias, média de despesas de rua por dia trabalhado e 10% de margem.
        </p>
        <div className="mt-4 border-t border-white/10 pt-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
          <div className="text-[10px] text-white/50">
            Cálculo tributário disponível abaixo.
          </div>
          <a href="mailto:contato@approutinetech.com.br" className="text-xs font-bold text-blue-200 hover:text-white transition-colors flex items-center gap-1">
            Dúvidas/Suporte: contato@approutinetech.com.br
          </a>
        </div>
      </div>

      <AnimatePresence>
        {modalType && (
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setModalType(null)} 
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm" 
            />
            <motion.div 
              initial={{ y: "100%" }} 
              animate={{ y: 0 }} 
              exit={{ y: "100%" }} 
              className="relative bg-white w-full max-w-md max-h-[80vh] rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl flex flex-col"
            >
              <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className={cn(
                    "p-2 rounded-xl",
                    modalType === 'ganhos' ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"
                  )}>
                    {modalType === 'ganhos' ? <TrendingUp size={20} /> : <TrendingDown size={20} />}
                  </div>
                  <h2 className="font-bold text-slate-800 text-lg tracking-tight">
                    {modalType === 'ganhos' ? 'Ganhos Brutos do Mês' : 'Despesas de Rua do Mês'}
                  </h2>
                </div>
                <button 
                  onClick={() => setModalType(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-full transition-colors"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="p-5 overflow-y-auto space-y-3 bg-white">
                {detailsList.length > 0 ? (
                  <div className="space-y-3">
                    {detailsList.map((item, idx) => (
                      <div key={`detail-${item.name}-${idx}`} className="flex justify-between items-center p-3 rounded-2xl border border-slate-100 bg-slate-50/50">
                        <span className="font-bold text-slate-700">{item.name}</span>
                        <span className={cn(
                          "font-black text-lg",
                          modalType === 'ganhos' ? "text-emerald-600" : "text-rose-600"
                        )}>
                          {formatCurrency(item.total)}
                        </span>
                      </div>
                    ))}
                    <div className="pt-4 border-t border-slate-100 flex justify-between items-center">
                      <span className="font-black text-slate-400 uppercase tracking-widest text-xs">Total Parcial</span>
                      <span className={cn(
                        "font-black text-xl",
                        modalType === 'ganhos' ? "text-emerald-600" : "text-rose-600"
                      )}>
                        {formatCurrency(detailsList.reduce((acc, item) => acc + item.total, 0))}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-8 text-slate-400">
                    <p className="font-bold">Nenhum registro encontrado</p>
                    <p className="text-sm">Os lançamentos deste mês aparecerão aqui.</p>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StatCard({ title, value, icon, color, onClick }: { title: string, value: string, icon: ReactNode, color: 'emerald' | 'rose', onClick?: () => void }) {
  return (
    <div 
      onClick={onClick}
      className={cn(
        "bg-white/10 backdrop-blur-md p-4 rounded-3xl shadow-xl border border-white/10 flex flex-col justify-center",
        onClick && "cursor-pointer hover:bg-white/20 active:scale-95 transition-all"
      )}
    >
      <div className={cn(
        "p-2 rounded-xl w-fit mb-3",
        color === 'emerald' ? "bg-emerald-500/20" : "bg-rose-500/20"
      )}>
        {icon}
      </div>
      <p className="text-[10px] font-bold text-blue-200 uppercase tracking-wider mb-1">{title}</p>
      <p className="text-lg font-black text-white tracking-tight">{value}</p>
    </div>
  );
}

