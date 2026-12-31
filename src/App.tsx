/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo, useRef, ReactNode, useCallback, Component, ErrorInfo } from 'react';
import { 
  LayoutDashboard, 
  PlusCircle, 
  History, 
  Settings, 
  TrendingUp, 
  TrendingDown, 
  Wallet, 
  Fuel, 
  Car, 
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  LogOut,
  Menu,
  X,
  BarChart3,
  LogIn,
  MapPin,
  HelpCircle
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { format, startOfMonth, endOfMonth, isWithinInterval, parseISO, startOfDay, endOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn, cleanObject, parseEntryDate, truncateLargeFields, getEntryDateTimeSortKey } from './lib/utils';
import { Entry, FixedCost, Category, AppState, MaintenanceInterval, PrivateRide, PrivateRidesSettings } from './types';
import { DEFAULT_PRIVATE_RIDES_SETTINGS, DEFAULT_CATEGORIES, DEFAULT_FIXED_COSTS, DEFAULT_EARNING_CATEGORIES, DEFAULT_MAINTENANCE_INTERVALS, DEFAULT_REFUND_CATEGORIES } from './constants';

// Firebase
import { auth, db, googleProvider } from './firebase';
import { 
  onAuthStateChanged, 
  signInWithPopup, 
  signInWithRedirect,
  getRedirectResult,
  signOut, 
  User 
} from 'firebase/auth';
import { 
  doc, 
  setDoc, 
  onSnapshot, 
  collection, 
  query, 
  orderBy, 
  deleteDoc,
  getDoc,
  getDocFromServer,
  writeBatch,
  deleteField
} from 'firebase/firestore';

import { handleFirestoreError, OperationType } from './lib/firestore-errors';
import { trackPage } from './lib/analytics';
import { trackVisit, getGlobalStats } from './services/statsService';
import { GlobalStats } from './types';
import ErrorBoundary from './components/ErrorBoundary';

import LandingPage from './components/LandingPage';
import TrialExpiredView from './components/TrialExpiredView';
import { useSubscription } from './lib/useSubscription';
import Dashboard from './components/Dashboard';
import DashboardGraphics from './components/DashboardGraphics';
import EntryForm from './components/EntryForm';
import EntryList from './components/EntryList';
import { buildHistoryFuelCache } from './lib/fuel-calculator';
import SettingsView from './components/SettingsView';
import ReportsView from './components/ReportsView';
import FuelMap from './components/FuelMap';
import MaintenanceView from './components/MaintenanceView';
import TutorialModal from './components/TutorialModal';
import PWAPrompt from './components/PWAPrompt';
import AIVideoStudio from './components/AIVideoStudio';
import firebaseConfig from '../firebase-applet-config.json';
import MarketingFlyer from './components/MarketingFlyer';
import ManualModal from './components/ManualModal';
import PrivateRidesAgendaView from './components/PrivateRidesAgendaView';
import PrivateRideCalculatorModal from './components/PrivateRideCalculatorModal';
import PrivateRidesSettingsModal from './components/PrivateRidesSettingsModal';
import SystemMaintenanceView from './components/SystemMaintenanceView';
import { DEMO_USER, buildDemoState } from './lib/demoData';
import { checkAndNotifyDailyGoal, checkAndNotifyMaintenance } from './services/notificationService';

const APP_VERSION = '1.3.0';
 
export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [isManualOpen, setIsManualOpen] = useState(false);
  // Modo demonstração: dados fictícios só em memória (nada é lido/gravado no Firebase)
  const [isDemo, setIsDemo] = useState(false);
  const [demoShowBanner, setDemoShowBanner] = useState(true);
  const isDemoRef = useRef(false);
  
  useEffect(() => {
    async function testConnection() {
      try {
        await getDocFromServer(doc(db, 'test', 'connection'));
      } catch (error) {
        // Only log configuration warning if we suspect it's actually a config issue
        // and NOT just a typical offline situation.
        if (error instanceof Error) {
          if (error.message.includes('the client is offline')) {
            // Silence the "check configuration" warning when just offline,
            // as Firestore handles offline gracefully.
            console.log("Firestore is in offline mode.");
          } else {
            console.error("Firestore connectivity test failed:", error);
          }
        }
      }
    }
    testConnection();
  }, []);
  
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'graphics' | 'history' | 'map' | 'reports' | 'settings' | 'maintenance' | 'private'>('dashboard');
  const [privateRides, setPrivateRides] = useState<PrivateRide[]>([]);
  const [privateRidesSettings, setPrivateRidesSettings] = useState<PrivateRidesSettings>(DEFAULT_PRIVATE_RIDES_SETTINGS as PrivateRidesSettings);
  const [isPrivateCalcOpen, setIsPrivateCalcOpen] = useState(false);
  const [isPrivateSettingsOpen, setIsPrivateSettingsOpen] = useState(false);
  const [editingPrivateRide, setEditingPrivateRide] = useState<PrivateRide | null>(null);
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [editingEntry, setEditingEntry] = useState<Entry | null>(null);
  const [dismissedTutorialSession, setDismissedTutorialSession] = useState(false);
  const [isAIVideoStudioOpen, setIsAIVideoStudioOpen] = useState(false);
  const [globalStats, setGlobalStats] = useState<GlobalStats | null>(null);
  const [state, setState] = useState<AppState>({
    entries: [],
    fixedCosts: DEFAULT_FIXED_COSTS,
    categories: DEFAULT_CATEGORIES,
    earningCategories: DEFAULT_EARNING_CATEGORIES,
    refundCategories: DEFAULT_REFUND_CATEGORIES,
    currentKm: 0,
    targetKm: 0,
    workDaysPerMonth: 22,
    maintenanceIntervals: DEFAULT_MAINTENANCE_INTERVALS,
    appConfig: {
      publishedVersion: APP_VERSION,
      betaVersion: APP_VERSION,
      maintenanceMode: false
    },
    isConfigLoaded: false
  });

  // Force update if hardcoded app version changes
  useEffect(() => {
    const lastVersion = localStorage.getItem('app_version');
    console.log("App Initialization: Checking app version", { current: APP_VERSION, stored: lastVersion });
    if (lastVersion && lastVersion !== APP_VERSION) {
      console.log(`New version detected: ${APP_VERSION}. Clearing cache and reloading...`);
      if ('caches' in window) {
        caches.keys().then(names => {
          for (let name of names) {
            caches.delete(name);
          }
        });
      }
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(registrations => {
          for (let registration of registrations) {
            registration.unregister();
          }
          localStorage.setItem('app_version', APP_VERSION);
          window.location.reload();
        });
      } else {
        localStorage.setItem('app_version', APP_VERSION);
        window.location.reload();
      }
    } else {
      localStorage.setItem('app_version', APP_VERSION);
    }
  }, []);

  // Force update if remote publishedVersion changes
  useEffect(() => {
    // Only check for remote updates if we have successfully loaded the config from Firebase
    if (!state.isConfigLoaded || !state.appConfig?.publishedVersion) return;
    
    const adminMode = user?.email === "leandrosolon@gmail.com";
    const remoteVersion = state.appConfig.publishedVersion;
    const currentStoredVersion = localStorage.getItem('remote_published_version') || remoteVersion;
    
    // Only reload if the remote version changes mid-session or across sessions
    if (currentStoredVersion !== remoteVersion) {
      console.log(`Remote update detected! Old: ${currentStoredVersion}, New: ${remoteVersion}. Triggering reload...`);
      localStorage.setItem('remote_published_version', remoteVersion);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(registrations => {
          for (let registration of registrations) {
            registration.unregister();
          }
          window.location.reload();
        });
      } else {
        window.location.reload();
      }
    } else {
      console.log('No remote version update required.');
      // Just track it silently
      localStorage.setItem('remote_published_version', remoteVersion);
    }
  }, [state.appConfig?.publishedVersion, state.isConfigLoaded, user]);

  // Registra as telas visitadas (só envia algo com o aceite de estatísticas)
  useEffect(() => {
    if (!isAuthReady) return;
    trackPage(user ? `/${activeTab}` : '/landing', user ? (activeTab.charAt(0).toUpperCase() + activeTab.slice(1)) : 'Home');
  }, [activeTab, user, isAuthReady]);
  // Auth Listener
  useEffect(() => {
    // Check for redirect result first
    getRedirectResult(auth).catch(error => {
      console.error("Erro no resultado do redirect:", error);
      if (error.code === 'auth/unauthorized-domain') {
        setAuthError("Este domínio não está autorizado no Firebase. Adicione o domínio atual aos domínios autorizados no console do Firebase.");
      } else if (error.code === 'auth/network-request-failed') {
        setAuthError("Erro de rede ao processar o login. Verifique sua conexão ou tente novamente.");
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      console.log("App Initialization: onAuthStateChanged triggered", { loggedIn: !!currentUser, uid: currentUser?.uid });
      // Em modo demonstração, o usuário fictício não pode ser sobrescrito pelo Firebase Auth
      if (!isDemoRef.current) {
        setUser(currentUser);
      }
      setIsAuthReady(true);
      if (currentUser) {
        console.log("Logged in user:", currentUser.email);
      }
    });
    return () => unsubscribe();
  }, []);

  // Online/Offline Listener
  useEffect(() => {
    if (isAuthReady && user && !isDemo) {
      trackVisit({
        uid: user.uid,
        email: user.email,
        displayName: user.displayName
      });
    }
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isAuthReady, user, isDemo]);

  // Firestore Sync
  useEffect(() => {
    if (!user || isDemo) return;

    // Sync User Config
    console.log("App Initialization: Syncing User Config for", user.uid);
    const userDocRef = doc(db, 'users', user.uid);
    const unsubConfig = onSnapshot(userDocRef, (docSnap) => {
      console.log("App Initialization: User Config snapshot received");
      if (docSnap.exists()) {
        const data = docSnap.data();
        
        // Merge categories to ensure new defaults (like subcategories) are added
        const userCategories = data.categories || [];
        const mergedCategories: Category[] = [];
        const seenCatIds = new Set<string>();
        
        for (const cat of userCategories) {
          if (!seenCatIds.has(cat.id)) {
            mergedCategories.push(cat);
            seenCatIds.add(cat.id);
          }
        }
        
        DEFAULT_CATEGORIES.forEach(defaultCat => {
          if (!seenCatIds.has(defaultCat.id)) {
            mergedCategories.push(defaultCat);
            seenCatIds.add(defaultCat.id);
          }
        });

        // Merge maintenance intervals
        const userIntervals = data.maintenanceIntervals || [];
        const mergedIntervals: MaintenanceInterval[] = [];
        const seenIntervalIds = new Set<string>();
        
        for (const interval of userIntervals) {
          if (!seenIntervalIds.has(interval.id)) {
            mergedIntervals.push(interval);
            seenIntervalIds.add(interval.id);
          }
        }
        
        DEFAULT_MAINTENANCE_INTERVALS.forEach(defaultInt => {
          if (!seenIntervalIds.has(defaultInt.id)) {
            mergedIntervals.push(defaultInt);
            seenIntervalIds.add(defaultInt.id);
          }
        });

        // Deduplicate fixed costs
        const rawFixedCosts = data.fixedCosts || DEFAULT_FIXED_COSTS;
        const uniqueFixedCosts: FixedCost[] = [];
        const seenFixedIds = new Set<string>();
        for (const fc of rawFixedCosts) {
          if (!seenFixedIds.has(fc.id)) {
            uniqueFixedCosts.push(fc);
            seenFixedIds.add(fc.id);
          }
        }

        // Deduplicate earning categories
        const rawEarningCats = data.earningCategories || DEFAULT_EARNING_CATEGORIES;
        const uniqueEarningCats: Category[] = [];
        const seenEarningIds = new Set<string>();
        for (const cat of rawEarningCats) {
          if (!seenEarningIds.has(cat.id)) {
            uniqueEarningCats.push(cat);
            seenEarningIds.add(cat.id);
          }
        }

        // Deduplicate refund categories
        const rawRefundCats = data.refundCategories || DEFAULT_REFUND_CATEGORIES;
        const uniqueRefundCats: Category[] = [];
        const seenRefundIds = new Set<string>();
        for (const cat of rawRefundCats) {
          if (!seenRefundIds.has(cat.id)) {
            uniqueRefundCats.push(cat);
            seenRefundIds.add(cat.id);
          }
        }

        let trialStart = data.trialStartDate;
        
        if (user.email === 'leandrosolon0@gmail.com' && data.extendedTrial2026) {
           const oldDate = new Date();
           oldDate.setDate(oldDate.getDate() - 31);
           trialStart = oldDate.toISOString();
           setDoc(userDocRef, { trialStartDate: trialStart, extendedTrial2026: deleteField() }, { merge: true });
        }

        setState(prev => ({
          ...prev,
          fixedCosts: uniqueFixedCosts,
          categories: mergedCategories,
          earningCategories: uniqueEarningCats,
          refundCategories: uniqueRefundCats,
          currentKm: data.currentKm || 0,
          targetKm: data.targetKm || 0,
          workDaysPerMonth: data.workDaysPerMonth !== undefined ? Number(data.workDaysPerMonth) : 22,
          combustivelPrincipal: data.combustivelPrincipal || undefined,
          maintenanceIntervals: mergedIntervals,
          trialStartDate: trialStart,
          hasSeenTutorial: data.hasSeenTutorial ?? false,
          tutorialOptOut: data.tutorialOptOut ?? false
        }));
        setPrivateRidesSettings({ ...(DEFAULT_PRIVATE_RIDES_SETTINGS as PrivateRidesSettings), ...(data.privateRidesSettings || {}) });
      } else {
        // Initialize user doc if it doesn't exist
        // Note: Do not write arrays here because if this is triggered during an offline cache miss
        // where docSnap.exists() is falsely reported as false, setDoc with merge:true will OVERWRITE 
        // existing arrays in the cloud once reconnected.
        const initializeUser = async () => {
          let trialStart = new Date().toISOString();
          
          if (user.email) {
            try {
              const trialRef = doc(db, 'trials', user.email.toLowerCase());
              const trialSnap = await getDocFromServer(trialRef).catch(() => getDoc(trialRef));
              if (trialSnap.exists()) {
                trialStart = trialSnap.data().trialStartDate;
              } else {
                await setDoc(trialRef, { trialStartDate: trialStart }, { merge: true });
              }
            } catch (err) {
              console.warn("Could not fetch or set trial document", err);
            }
          }

          const now = new Date().toISOString();
          setDoc(userDocRef, cleanObject({
            email: user.email,
            displayName: user.displayName,
            currentKm: 0,
            targetKm: 0,
            trialStartDate: trialStart,
            visitCount: 1,
            lastSeen: now,
            tutorialOptOut: false
          }), { merge: true });
        };
        
        initializeUser();
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}`);
    });

    // Sync Entries
    console.log("App Initialization: Syncing Entries for", user.uid);
    const entriesRef = collection(db, 'users', user.uid, 'entries');
    const unsubEntries = onSnapshot(entriesRef, (snapshot) => {
      console.log("App Initialization: Entries snapshot received, count:", snapshot.size);
      const entriesData = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      })) as Entry[];
      
      // Sort by data desc, then createdAt time desc to ensure chronological order
      const sortedEntries = entriesData.sort((a, b) => {
        return getEntryDateTimeSortKey(b).localeCompare(getEntryDateTimeSortKey(a));
      });
      
      setState(prev => ({ ...prev, entries: sortedEntries }));
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `users/${user.uid}/entries`);
    });

    // Sync App Config
    console.log("App Initialization: Syncing global App Config");
    const configRef = doc(db, 'config', 'app');
    const unsubAppConfig = onSnapshot(configRef, (docSnap) => {
      if (docSnap.exists()) {
        const config = docSnap.data() as any;
        console.log("App Config Loaded:", config);
        setState(prev => ({ ...prev, appConfig: config, isConfigLoaded: true }));
      } else {
        console.log("App Config not found, using defaults");
        // Default config if it doesn't exist yet
        setState(prev => ({ 
          ...prev, 
          appConfig: {
            publishedVersion: '1.1.3',
            betaVersion: '1.1.3',
            maintenanceMode: false
          },
          isConfigLoaded: true
        }));
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, 'config/app');
    });

    // Fetch Global Stats
    getGlobalStats().then(stats => {
      if (stats) setGlobalStats(stats);
    });

    return () => {
      unsubConfig();
      unsubEntries();
      unsubAppConfig();
    };
  }, [user, isAuthReady, isDemo]);

  const [authError, setAuthError] = useState<string | null>(null);

  const isAdmin = useMemo(() => {
    if (!user?.email) return false;
    return user.email.toLowerCase().trim() === 'leandrosolon@gmail.com';
  }, [user, isDemo]);

  // Inicia a demonstração com um usuário genérico e dados fictícios (somente em memória)
  const startDemo = useCallback((showBanner = true) => {
    const demo = buildDemoState();
    isDemoRef.current = true;
    setIsDemo(true);
    setDemoShowBanner(showBanner);
    setState(prev => ({ ...prev, ...demo }));
    setUser(DEMO_USER);
    setActiveTab('dashboard');
  }, []);

  // Atalhos de URL: ?demo=1 (com faixa "dados fictícios") e ?demo=limpo (sem a faixa, para gravar vídeo)
  useEffect(() => {
    const demoParam = new URLSearchParams(window.location.search).get('demo');
    if (demoParam === '1' || demoParam === 'limpo') {
      startDemo(demoParam !== 'limpo');
    }
  }, [startDemo]);

  const handleLogin = async () => {
    setAuthError(null);
    console.log("Iniciando processo de login...");
    try {
      // Prefer popup as it's more reliable in this environment
      console.log("Usando popup para login...");
      const result = await signInWithPopup(auth, googleProvider);
      console.log("Login bem-sucedido:", result.user.email);
    } catch (error: any) {
      console.error("Erro detalhado de login:", error);
      
      if (error.code === 'auth/popup-closed-by-user') {
        console.log("Login cancelado pelo usuário (popup fechado).");
        setAuthError("O login foi cancelado ou o popup foi fechado. Tente novamente ou abra o app em uma nova aba se o problema persistir.");
      } else if (error.code === 'auth/popup-blocked') {
        console.log("Popup bloqueado, tentando login com redirecionamento...");
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectError: any) {
          console.error("Erro ao tentar redirecionamento de login:", redirectError);
          setAuthError("O popup de login foi bloqueado e o redirecionamento falhou. Por favor, permita popups para este site ou abra o app em uma nova aba.");
        }
      } else if (error.code === 'auth/unauthorized-domain') {
        setAuthError("Este domínio não está autorizado no Firebase Authentication. Por favor, adicione-o aos 'Domínios Autorizados' no console do Firebase.");
      } else if (error.code === 'auth/operation-not-allowed') {
        setAuthError("O login com Google não está ativado no seu projeto Firebase. Ative-o no console do Firebase.");
      } else if (error.code === 'auth/network-request-failed') {
        setAuthError("Erro de rede ao tentar conectar com o Google. Verifique sua conexão com a internet ou tente desativar extensões de bloqueio (AdBlock/VPN).");
      } else {
        setAuthError(`Erro ao entrar: ${error.message || "Erro desconhecido"}. Verifique se o domínio está autorizado no Firebase.`);
      }
    }
  };

  const handleLogout = async () => {
    if (isDemoRef.current) {
      // Sair da demonstração: volta para a landing page e descarta os dados fictícios
      isDemoRef.current = false;
      setIsDemo(false);
      setUser(null);
      setActiveTab('dashboard');
      setState(prev => ({
        ...prev,
        entries: [],
        fixedCosts: DEFAULT_FIXED_COSTS,
        categories: DEFAULT_CATEGORIES,
        earningCategories: DEFAULT_EARNING_CATEGORIES,
        refundCategories: DEFAULT_REFUND_CATEGORIES,
        currentKm: 0,
        targetKm: 0,
        workDaysPerMonth: 22,
        combustivelPrincipal: undefined,
        maintenanceIntervals: DEFAULT_MAINTENANCE_INTERVALS,
        trialStartDate: undefined,
        hasSeenTutorial: false,
        tutorialOptOut: false
      }));
      window.history.replaceState({}, '', window.location.pathname);
      return;
    }
    try {
      // Clear state immediately for UI responsiveness
      setUser(null);
      
      // Sign out from Firebase
      await signOut(auth);
      
      // Clear any local storage that might interfere
      localStorage.clear();
      sessionStorage.clear();
    } catch (error) {
      console.error("Logout error:", error);
    }
  };

  // Lançamentos do mês que contam para o lucro. Gastos de "Viagem pessoal" ficam de fora.
  const currentMonthEntries = useMemo(() => {
    const start = startOfMonth(new Date());
    const end = endOfMonth(new Date());
    return state.entries.filter(entry => {
      if (entry.viagemPessoal) return false;
      const date = parseEntryDate(entry.data);
      return isWithinInterval(date, { start, end });
    });
  }, [state.entries]);

  // Total gasto em viagem pessoal no mês (só para mostrar numa linha separada)
  const personalTripMonthTotal = useMemo(() => {
    const start = startOfMonth(new Date());
    const end = endOfMonth(new Date());
    return state.entries
      .filter(entry => entry.viagemPessoal && entry.tipo === 'Despesa' && isWithinInterval(parseEntryDate(entry.data), { start, end }))
      .reduce((acc, entry) => acc + (entry.valor || 0), 0);
  }, [state.entries]);

  // Cache do Histórico: calculado uma vez e só refeito quando lançamentos/categorias mudam
  const historyFuelCache = useMemo(() => {
    try {
      return buildHistoryFuelCache(state.entries, state.categories);
    } catch {
      return undefined;
    }
  }, [state.entries, state.categories]);

  const totals = useMemo(() => {
    const earnings = currentMonthEntries
      .filter(e => e.tipo === 'Ganhos')
      .reduce((acc, curr) => acc + (curr.valor || 0), 0);
    
    const expenses = currentMonthEntries
      .filter(e => e.tipo === 'Despesa')
      .reduce((acc, curr) => acc + (curr.valor || 0), 0);
    
    const now = new Date();
    const currentMonthStr = format(now, 'yyyy-MM');

    const activeFixedCosts = state.fixedCosts.filter(fc => {
      const start = fc.dataInicio || '0000-00';
      const end = fc.dataFim || '9999-12';
      return currentMonthStr >= start && currentMonthStr <= end;
    });

    const totalFixedCosts = activeFixedCosts.reduce((acc, curr) => acc + curr.valorMensal, 0);
    
    // 1. Identify which expenses are payments of fixed costs referencing this month (COMPLIANCE)
    const fixedCostPayments = state.entries.filter(e => {
      if (e.tipo !== 'Despesa') return false;

      let refMonth = e.referenciaMes;
      if (!refMonth) {
        const d = parseEntryDate(e.data);
        refMonth = format(d, 'yyyy-MM');
      }
      
      if (refMonth !== currentMonthStr) return false;

      const cat = state.categories.find(c => c.id === e.categoriaId);
      const categoryName = cat?.nome.toLowerCase().trim() || '';
      const obs = e.obs?.toLowerCase().trim() || '';
      
      return activeFixedCosts.some(fc => {
        const fcItem = fc.item.toLowerCase().trim();
        return categoryName === fcItem || obs === fcItem;
      });
    });

    const paidFixedCostsSum = fixedCostPayments.reduce((acc, curr) => acc + curr.valor, 0);

    // 2. Identify which expenses were made THIS MONTH that are fixed cost payments (CASH FLOW)
    // This is used to separate fixed from variable expenses in the current month view
    const fixedCostPaymentIds: string[] = [];
    const paidThisMonthFixedCostPayments = currentMonthEntries.filter(e => {
      if (e.tipo !== 'Despesa') return false;
      const cat = state.categories.find(c => c.id === e.categoriaId);
      const categoryName = cat?.nome.toLowerCase().trim() || '';
      const obs = e.obs?.toLowerCase().trim() || '';
      
      const isFixed = state.fixedCosts.some(fc => {
        const fcItem = fc.item.toLowerCase().trim();
        return categoryName === fcItem || obs === fcItem;
      });

      if (isFixed && e.id) {
        fixedCostPaymentIds.push(e.id);
      }
      return isFixed;
    });

    const paidThisMonthFixedCostSum = paidThisMonthFixedCostPayments.reduce((acc, curr) => acc + curr.valor, 0);

    // Expenses that are NOT fixed cost payments (daily expenses)
    const dailyExpenses = expenses - paidThisMonthFixedCostSum;

    // Saldo a Pagar = (Total Fixed Costs - Paid Fixed Costs) + Daily Expenses
    // We use Math.max(0, ...) to ensure we don't show negative balance if a payment was higher than expected
    const remainingFixedCosts = Math.max(0, totalFixedCosts - paidFixedCostsSum);
    const balanceToPay = remainingFixedCosts + dailyExpenses;

    // Real Profit = Earnings - Daily Expenses - Total Fixed Costs
    // This correctly accounts for the fixed costs once, regardless of whether they were paid or not
    const balance = earnings - dailyExpenses - totalFixedCosts;

    // Prepare detail of paid fixed costs
    const paidFixedCostsDetails = fixedCostPayments.map(e => {
        const cat = state.categories.find(c => c.id === e.categoriaId);
        return {
            item: cat?.nome || 'Despesa',
            valor: e.valor,
            data: e.data
        };
    });

    const startOfTodayDt = startOfDay(now);
    const endOfTodayDt = endOfDay(now);
    const todayEntries = currentMonthEntries.filter(e => {
      const eDate = parseEntryDate(e.data);
      return isWithinInterval(eDate, { start: startOfTodayDt, end: endOfTodayDt });
    });

    const todayEarnings = todayEntries
      .filter(e => e.tipo === 'Ganhos')
      .reduce((acc, curr) => acc + (curr.valor || 0), 0);

    const todayExpensesRaw = todayEntries
      .filter(e => e.tipo === 'Despesa')
      .reduce((acc, curr) => acc + (curr.valor || 0), 0);

    const todayFixedCostPayments = todayEntries.filter(e => {
      if (e.tipo !== 'Despesa') return false;
      const cat = state.categories.find(c => c.id === e.categoriaId);
      const categoryName = cat?.nome.toLowerCase().trim() || '';
      const obs = e.obs?.toLowerCase().trim() || '';
      return activeFixedCosts.some(fc => {
        const fcItem = fc.item.toLowerCase().trim();
        return categoryName === fcItem || obs === fcItem;
      });
    }).reduce((acc, curr) => acc + curr.valor, 0);

    const todayExpenses = todayExpensesRaw - todayFixedCostPayments;

    const totalMonthlyObligations = totalFixedCosts + dailyExpenses;
    const progress = totalMonthlyObligations > 0 
        ? Math.min(100, (earnings / totalMonthlyObligations) * 100) 
        : 100;

    // Identify unpaid fixed costs
    const unpaidFixedCosts = activeFixedCosts.filter(fc => {
        const paidAmount = fixedCostPayments
            .filter(e => {
                const cat = state.categories.find(c => c.id === e.categoriaId);
                const categoryName = cat?.nome.toLowerCase().trim() || '';
                const obs = e.obs?.toLowerCase().trim() || '';
                const fcItem = fc.item.toLowerCase().trim();
                return categoryName === fcItem || obs === fcItem;
            })
            .reduce((acc, e) => acc + e.valor, 0);
        
        // Define a tolerance of R$ 1000,00 to treat as "Paid" even if values differ slightly
        const TOLERANCE = 1000.00;
        return (fc.valorMensal - paidAmount) > TOLERANCE;
    }).map(fc => fc.item);
    
    return { earnings, expenses, totalFixedCosts, paidFixedCostsSum, balance, progress, balanceToPay, dailyExpenses, todayEarnings, todayExpenses, paidFixedCostsDetails, unpaidFixedCosts, fixedCostPaymentIds, personalTripExpenses: personalTripMonthTotal };
  }, [currentMonthEntries, state.fixedCosts, state.categories, personalTripMonthTotal]);

  const nextOilChange = useMemo(() => {
    const oilInterval = state.maintenanceIntervals.find(m => m.id === 'oil')?.intervaloKm || 10000;
    const oilEntries = state.entries.filter(e => {
      const cat = state.categories.find(c => c.id === e.categoriaId);
      const name = cat?.nome.toLowerCase() || '';
      return (name === 'troca de oleo' || name === 'troca de óleo') && e.km;
    });
    if (oilEntries.length === 0) return null;
    const maxOilKm = Math.max(...oilEntries.map(e => e.km || 0));
    return maxOilKm + oilInterval;
  }, [state.entries, state.categories, state.maintenanceIntervals]);

  const lastRecordedKm = useMemo(() => {
    let maxKm = state.currentKm || 0;
    if (state.entries && state.entries.length > 0) {
      for (const e of state.entries) {
        if (e.km && typeof e.km === 'number' && e.km > maxKm) {
          maxKm = e.km;
        }
      }
    }
    return maxKm;
  }, [state.currentKm, state.entries]);

  // Handle PWA notification click routing (switching tab)
  useEffect(() => {
    if ('serviceWorker' in navigator) {
      const handleSwMessage = (event: MessageEvent) => {
        if (event.data?.type === 'NAVIGATE_TAB' && event.data.tab) {
          setActiveTab(event.data.tab);
        }
      };
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
      
      const handleCustomNav = (e: any) => {
        if (e.detail?.tab) setActiveTab(e.detail.tab);
      };
      window.addEventListener('lucro:navigate-tab', handleCustomNav);

      return () => {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
        window.removeEventListener('lucro:navigate-tab', handleCustomNav);
      };
    }
  }, []);

  // Monitor and trigger PWA Push Notifications for daily goals & maintenance alerts
  useEffect(() => {
    if (!user || !state.isConfigLoaded) return;

    // 1. Meta Diária: Custo Fixo Diário + Despesas de Hoje + 10% de margem
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const dailyFixed = totals.totalFixedCosts / daysInMonth;
    const dailyTarget = (dailyFixed + totals.todayExpenses) * 1.1;

    if (dailyTarget > 0 && totals.todayEarnings > 0) {
      checkAndNotifyDailyGoal(totals.todayEarnings, dailyTarget).catch(err => {
        console.warn('Erro ao verificar notificação de meta:', err);
      });
    }

    // 2. Manutenções Preventivas e Troca de Óleo
    if (lastRecordedKm > 0 && state.maintenanceIntervals) {
      checkAndNotifyMaintenance(
        lastRecordedKm,
        state.maintenanceIntervals,
        state.entries,
        state.categories
      ).catch(err => {
        console.warn('Erro ao verificar notificação de manutenção:', err);
      });
    }
  }, [
    user,
    state.isConfigLoaded,
    totals.todayEarnings,
    totals.todayExpenses,
    totals.totalFixedCosts,
    lastRecordedKm,
    state.entries.length,
    state.maintenanceIntervals
  ]);

  // Corridas particulares (agendamentos com sinal)
  useEffect(() => {
    if (!user || isDemo) { setPrivateRides([]); return; }
    const ridesRef = collection(db, 'users', user.uid, 'privateRides');
    const unsub = onSnapshot(ridesRef, (snap) => {
      setPrivateRides(snap.docs.map(d => ({ ...(d.data() as PrivateRide), id: d.id })));
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, `users/${user.uid}/privateRides`);
    });
    return () => unsub();
  }, [user, isDemo]);

  const handleSavePrivateSettings = async (newSettings: PrivateRidesSettings) => {
    if (!user || isDemo) return;
    setPrivateRidesSettings(newSettings);
    await setDoc(doc(db, 'users', user.uid), cleanObject({ privateRidesSettings: newSettings }), { merge: true });
  };

  const handleAddEntry = async (entryData: Omit<Entry, 'id'> | Omit<Entry, 'id'>[]) => {
    if (!user) return;

    if (isDemo) {
      const list = Array.isArray(entryData) ? entryData : [entryData];
      setState(prev => {
        let entries = [...prev.entries];
        let latestKm = 0;
        list.forEach(item => {
          const cleaned = cleanObject(item);
          if (editingEntry && !Array.isArray(entryData)) {
            entries = entries.map(x => x.id === editingEntry.id ? ({ ...cleaned, id: editingEntry.id } as Entry) : x);
          } else {
            entries.push({ ...cleaned, id: `demo-new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` } as Entry);
          }
          if (item.km && item.km > latestKm) latestKm = item.km;
        });
        entries.sort((a, b) => getEntryDateTimeSortKey(b).localeCompare(getEntryDateTimeSortKey(a)));
        return { ...prev, entries, currentKm: latestKm > (prev.currentKm || 0) ? latestKm : prev.currentKm };
      });
      setEditingEntry(null);
      setIsEntryModalOpen(false);
      return;
    }
    
    const entriesToAdd = Array.isArray(entryData) ? entryData : [entryData];
    const batch = writeBatch(db);
    
    try {
      let latestKm = 0;
      
      for (const entry of entriesToAdd) {
        const cleanedEntry = truncateLargeFields(cleanObject(entry));
        
        if (editingEntry && !Array.isArray(entryData)) {
          const entryRef = doc(db, 'users', user.uid, 'entries', editingEntry.id);
          batch.set(entryRef, cleanedEntry);
        } else {
          const entriesRef = collection(db, 'users', user.uid, 'entries');
          const newEntryRef = doc(entriesRef);
          batch.set(newEntryRef, cleanedEntry);
        }
        
        if (entry.km && entry.km > latestKm) {
          latestKm = entry.km;
        }
      }
      
      // Track contribution for new entries if not editing
      if (!editingEntry || Array.isArray(entryData)) {
        const userDocRef = doc(db, 'users', user.uid);
        batch.set(userDocRef, { 
          hasContributed: true,
          lastSeen: new Date().toISOString()
        }, { merge: true });
      }

      // Update current KM in user config if provided and higher than previous max
      const absoluteMaxKm = Math.max(state.currentKm || 0, latestKm);
      if (latestKm > 0 && latestKm >= absoluteMaxKm) {
        const userDocRef = doc(db, 'users', user.uid);
        batch.set(userDocRef, { currentKm: latestKm }, { merge: true });
      }
      
      await batch.commit();
      setEditingEntry(null);
      setIsEntryModalOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/entries`);
    }
  };

  const handleDeleteEntry = async (id: string) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, entries: prev.entries.filter(e => e.id !== id) }));
      return;
    }
    try {
      const entryRef = doc(db, 'users', user.uid, 'entries', id);
      await deleteDoc(entryRef);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `users/${user.uid}/entries/${id}`);
    }
  };

  const handleUpdateFixedCosts = useCallback(async (costs: FixedCost[]) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, fixedCosts: costs }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ fixedCosts: costs }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateEarningCategories = useCallback(async (categories: Category[]) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, earningCategories: categories }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ earningCategories: categories }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateRefundCategories = useCallback(async (categories: Category[]) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, refundCategories: categories }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ refundCategories: categories }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateEntries = useCallback(async (entries: Entry[]) => {
    // This is used for clear all or bulk import
    if (!user) return;
    if (isDemo) {
      setState(prev => {
        if (entries.length === 0) return { ...prev, entries: [] };
        const byId = new Map(prev.entries.map(e => [e.id, e] as [string, Entry]));
        entries.forEach((e, i) => {
          const id = e.id || `demo-import-${Date.now()}-${i}`;
          byId.set(id, { ...e, id });
        });
        const merged = Array.from(byId.values()).sort((a, b) => getEntryDateTimeSortKey(b).localeCompare(getEntryDateTimeSortKey(a)));
        return { ...prev, entries: merged };
      });
      return;
    }
    try {
      const entriesRef = collection(db, 'users', user.uid, 'entries');
      
      // If clearing all
      if (entries.length === 0) {
        const batch = writeBatch(db);
        state.entries.forEach(e => {
          batch.delete(doc(entriesRef, e.id));
        });
        await batch.commit();
        return;
      }

      // If importing
      // Firestore batches are limited to 500 operations
      const BATCH_SIZE = 400;
      for (let i = 0; i < entries.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = entries.slice(i, i + BATCH_SIZE);
        
        chunk.forEach(e => {
          const { id, ...data } = e;
          const entryId = id || crypto.randomUUID?.() || Math.random().toString(36).substring(2, 15);
          batch.set(doc(entriesRef, entryId), truncateLargeFields(cleanObject(data)));
        });
        
        await batch.commit();
      }
    } catch (error) {
      console.error('Bulk update error:', error);
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/entries (bulk)`);
    }
  }, [user, isDemo, state.entries]);

  const handleUpdateCategories = useCallback(async (categories: Category[]) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, categories: categories }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ categories: categories }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateTargetKm = useCallback(async (km: number) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, targetKm: km }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ targetKm: km }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateCurrentKm = useCallback(async (km: number) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, currentKm: km }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ currentKm: km }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateMaintenanceIntervals = useCallback(async (intervals: MaintenanceInterval[]) => {
    if (!user) return;
    if (isDemo) {
      setState(prev => ({ ...prev, maintenanceIntervals: intervals }));
      return;
    }
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ maintenanceIntervals: intervals }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateCombustivelPrincipal = useCallback(async (fuel: string) => {
    setState(prev => ({ ...prev, combustivelPrincipal: fuel }));
    if (!user || isDemo) return;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ combustivelPrincipal: fuel }), { merge: true });
    } catch (error) {
      console.warn('Erro ao atualizar combustível principal:', error);
    }
  }, [user, isDemo]);

  const handleUpdateWorkDaysPerMonth = useCallback(async (days: number) => {
    const safeDays = Math.min(31, Math.max(1, Math.round(days || 22)));
    setState(prev => ({ ...prev, workDaysPerMonth: safeDays }));
    if (!user || isDemo) return;
    try {
      const userDocRef = doc(db, 'users', user.uid);
      await setDoc(userDocRef, cleanObject({ workDaysPerMonth: safeDays }), { merge: true });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleUpdateAppConfig = useCallback(async (config: any) => {
    if (!isAdmin) return;
    try {
      const configRef = doc(db, 'config', 'app');
      await setDoc(configRef, cleanObject(config));
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'config/app');
    }
  }, [isAdmin]);

  const handleCloseTutorial = useCallback(async (dontShowAgain: boolean) => {
    if (!user || isDemo) return;
    setDismissedTutorialSession(true);
    try {
      if (dontShowAgain) {
        const userDocRef = doc(db, 'users', user.uid);
        await setDoc(userDocRef, { tutorialOptOut: true }, { merge: true });
      }
      // Suggest Fixed Costs by switching tab
      setActiveTab('settings');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
    }
  }, [user, isDemo]);

  const handleStartWithExamples = useCallback(async () => {
    if (!user || isDemo) return;
    try {
      const entriesRef = collection(db, 'users', user.uid, 'entries');
      const batch = writeBatch(db);
      const today = format(new Date(), 'yyyy/MM/dd');
      
      const examples = [
        {
          data: today,
          tipo: 'Ganhos',
          categoriaId: '10',
          valor: 250.50,
          obs: 'Exemplo: Ganhos totais do dia (Uber/99)',
          ganhos: { '1': 150.50, '2': 100.00 },
          createdAt: new Date().toISOString()
        },
        {
          data: today,
          tipo: 'Despesa',
          categoriaId: '1', // Abastecimento
          valor: 120.00,
          km: 125400,
          combustivel: 'Gasolina',
          quantidade: 20.5,
          valorUnitario: 5.85,
          obs: 'Exemplo: Abastecimento no Posto Shell',
          createdAt: new Date().toISOString()
        },
        {
          data: today,
          tipo: 'Despesa',
          categoriaId: '2', // Alimentação
          valor: 35.00,
          obs: 'Exemplo: Almoço no Restaurante do Posto',
          createdAt: new Date().toISOString()
        }
      ];

      examples.forEach(ex => {
        batch.set(doc(entriesRef), ex);
      });

      await batch.commit();
      await handleCloseTutorial(true);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/entries`);
    }
  }, [user, isDemo, handleCloseTutorial]);

  const { isSubscriber, isChecking, refresh: refreshSubscription } = useSubscription(isDemo ? null : user);

  const isTrialExpired = useMemo(() => {
    // Admin bypass
    if (user?.email === 'leandrosolon@gmail.com') return false;
    
    if (!state.trialStartDate) return false;
    const start = new Date(state.trialStartDate).getTime();
    const now = new Date().getTime();
    const thirtyDaysInMs = 30 * 24 * 60 * 60 * 1000;
    return (now - start) > thirtyDaysInMs;
  }, [state.trialStartDate, user?.email]);

  const isBeta = isAdmin && state.appConfig?.betaVersion !== state.appConfig?.publishedVersion && state.appConfig?.betaVersion !== APP_VERSION;

  if (!isAuthReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
      </div>
    );
  }

  if (state.appConfig?.maintenanceMode) {
    if (!isAdmin) {
      return <SystemMaintenanceView />;
    } else {
      // Admin sees a banner but isn't blocked
      console.log('Admin bypassing maintenance mode');
    }
  }

  if (!user) {
    return <LandingPage onLogin={handleLogin} onDemo={() => startDemo(true)} error={authError} />;
  }

  if (isTrialExpired && !isSubscriber) {
    if (isChecking) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      );
    }
    return <TrialExpiredView 
      onRefreshAccess={refreshSubscription}
      onLogout={handleLogout} 
      entries={state.entries} 
      categories={state.categories} 
      earningCategories={state.earningCategories} 
    />;
  }

  return (
    <ErrorBoundary>
      <div className={cn(
        "min-h-screen bg-[#0047AB] text-white font-sans pb-28 sm:pb-24 overflow-x-hidden selection:bg-blue-400 selection:text-white",
        isBeta && "beta-mode"
      )}>
      {/* Beta/Staging Banner */}
      {isBeta && (
        <div className="bg-purple-600 text-white text-[10px] font-bold py-1 px-4 text-center z-[100] flex items-center justify-center gap-2">
          <TrendingUp size={12} />
          MODO BETA: Você está visualizando alterações em validação (v{state.appConfig?.betaVersion})
        </div>
      )}
      
      {/* Faixa do modo demonstração */}
      {isDemo && demoShowBanner && (
        <div className="bg-amber-400 text-amber-950 text-[10px] font-black py-1 px-4 text-center z-[100] uppercase tracking-wider">
          Modo demonstração — dados fictícios, nada é salvo
        </div>
      )}

      {/* Offline Indicator */}
      <AnimatePresence>
        {!isOnline && (
          <motion.div
            initial={{ opacity: 0, y: -50 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -50 }}
            className="fixed top-0 left-0 right-0 bg-amber-500 text-white text-[10px] font-bold py-1 px-4 text-center z-[100] flex items-center justify-center gap-2"
          >
            <AlertCircle size={12} />
            MODO OFFLINE: Seus registros serão sincronizados quando houver internet.
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="bg-[#0047AB]/80 backdrop-blur-md text-white px-3 py-3 sm:p-4 sticky top-0 z-30 border-b border-white/10">
        <div className="max-w-md md:max-w-2xl lg:max-w-4xl mx-auto flex justify-between items-center gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="bg-white p-1.5 rounded-lg shadow-lg shadow-blue-900/20 shrink-0">
              <Car className="text-[#0047AB] size-5 sm:size-6" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1 sm:gap-1.5">
                <h1 className="font-bold text-sm sm:text-lg tracking-tight leading-none truncate">LucroNoVolante</h1>
                <span className="shrink-0 text-[9px] sm:text-[10px] font-black px-1.5 py-0.5 rounded-full bg-white/20 text-white tracking-wide">
                  v{APP_VERSION}
                </span>
              </div>
              {user.displayName && (
                <p className="text-[10px] opacity-80 font-medium mt-0.5 truncate">Olá, {user.displayName.split(' ')[0]}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <div className="text-right leading-tight">
              <p className="text-[9px] sm:text-[10px] opacity-80 uppercase font-semibold whitespace-nowrap">Resultado do mês</p>
              <p 
                className={cn(
                  "font-bold text-xs sm:text-sm whitespace-nowrap",
                  totals.balance >= 0 ? "text-emerald-400" : "text-rose-400",
                  "cursor-help"
                )}
                title="ganhos − despesas − todos os custos fixos do mês (pagos ou não)"
              >
                {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(totals.balance)}
              </p>
              <p className="text-[8px] opacity-60 leading-tight hidden sm:block">
                ganhos − despesas − todos os custos fixos
              </p>
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button 
                onClick={() => setIsManualOpen(true)}
                className="p-1.5 sm:p-2 bg-white/10 rounded-xl hover:bg-white/20 transition-colors"
                title="Guia de Uso"
                aria-label="Guia de Uso"
              >
                <HelpCircle className="size-4 sm:size-[18px]" />
              </button>
              <button 
                onClick={handleLogout}
                className="p-1.5 sm:p-2 bg-white/10 rounded-xl hover:bg-white/20 transition-colors"
                title={isDemo ? "Sair da demonstração" : "Sair"}
                aria-label={isDemo ? "Sair da demonstração" : "Sair"}
              >
                <LogOut className="size-4 sm:size-[18px]" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-md md:max-w-2xl lg:max-w-4xl mx-auto p-4">
        <AnimatePresence mode="wait">
          {activeTab === 'dashboard' && (
            <motion.div
              key="dashboard"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <Dashboard 
                totals={totals} 
                fixedCosts={state.fixedCosts} 
                nextOilChange={nextOilChange}
                currentKm={lastRecordedKm}
                targetKm={state.targetKm}
                workDaysPerMonth={state.workDaysPerMonth ?? 22}
                maintenanceIntervals={state.maintenanceIntervals}
                entries={state.entries}
                categories={state.categories}
                earningCategories={state.earningCategories}
                onViewMaintenance={() => setActiveTab('maintenance')}
                onOpenAIStudio={() => setIsAIVideoStudioOpen(true)}
                onOpenEntryModal={() => {
                  setEditingEntry(null);
                  setIsEntryModalOpen(true);
                }}
                isAdmin={isAdmin}
                uniqueVisitors={globalStats?.uniqueVisitors}
                email={user?.email || undefined}
              />
            </motion.div>
          )}
          {activeTab === 'private' && user && (
            <motion.div
              key="private"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              {isDemo ? (
                <div className="bg-white/10 border border-white/20 rounded-2xl p-6 text-center text-sm font-bold">
                  Corridas particulares não estão disponíveis no modo demonstração. Entre com sua conta para usar.
                </div>
              ) : (
                <PrivateRidesAgendaView
                  rides={privateRides}
                  settings={privateRidesSettings}
                  entries={state.entries}
                  fixedCosts={state.fixedCosts}
                  categories={state.categories}
                  earningCategories={state.earningCategories}
                  driverUid={user.uid}
                  driverName={user.displayName || 'Motorista'}
                  driverPhone={undefined}
                  onOpenCalculator={(ride) => { setEditingPrivateRide(ride || null); setIsPrivateCalcOpen(true); }}
                  onOpenSettings={() => setIsPrivateSettingsOpen(true)}
                  onAddEntry={handleAddEntry}
                />
              )}
            </motion.div>
          )}
          {activeTab === 'graphics' && (
            <motion.div
              key="graphics"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <DashboardGraphics 
                totals={totals}
                entries={state.entries}
                categories={state.categories}
              />
            </motion.div>
          )}
          {activeTab === 'maintenance' && (
            <motion.div
              key="maintenance"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <MaintenanceView 
                currentKm={lastRecordedKm}
                maintenanceIntervals={state.maintenanceIntervals}
                entries={state.entries}
                categories={state.categories}
                onNavigateToSettings={() => setActiveTab('settings')}
              />
            </motion.div>
          )}
          {activeTab === 'history' && (
            <motion.div
              key="history"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <EntryList 
                fuelCache={historyFuelCache}
                entries={state.entries} 
                categories={state.categories}
                earningCategories={state.earningCategories}
                refundCategories={state.refundCategories}
                onDelete={handleDeleteEntry} 
                onEdit={(entry) => {
                  setEditingEntry(entry);
                  setIsEntryModalOpen(true);
                }}
              />
            </motion.div>
          )}
          {activeTab === 'map' && user?.email === 'leandrosolon@gmail.com' && (
            <motion.div
              key="map"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <FuelMap 
                entries={state.entries}
                categories={state.categories}
                activeTab={activeTab}
              />
            </motion.div>
          )}
          {activeTab === 'reports' && (
            <motion.div
              key="reports"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <ReportsView 
                entries={state.entries} 
                categories={state.categories}
                earningCategories={state.earningCategories}
                refundCategories={state.refundCategories}
                monthlyTotals={totals}
              />
            </motion.div>
          )}
          {activeTab === 'settings' && (
            <motion.div
              key="settings"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10, transition: { duration: 0.1 } }}
            >
              <SettingsView 
                fixedCosts={state.fixedCosts} 
                onUpdateFixedCosts={handleUpdateFixedCosts}
                earningCategories={state.earningCategories}
                onUpdateEarningCategories={handleUpdateEarningCategories}
                refundCategories={state.refundCategories}
                onUpdateRefundCategories={handleUpdateRefundCategories}
                entries={state.entries}
                onUpdateEntries={handleUpdateEntries}
                categories={state.categories}
                onUpdateCategories={handleUpdateCategories}
                targetKm={state.targetKm}
                onUpdateTargetKm={handleUpdateTargetKm}
                currentKm={state.currentKm}
                onUpdateCurrentKm={handleUpdateCurrentKm}
                lastRecordedKm={lastRecordedKm}
                workDaysPerMonth={state.workDaysPerMonth ?? 22}
                onUpdateWorkDaysPerMonth={handleUpdateWorkDaysPerMonth}
                combustivelPrincipal={state.combustivelPrincipal}
                onUpdateCombustivelPrincipal={handleUpdateCombustivelPrincipal}
                maintenanceIntervals={state.maintenanceIntervals}
                onUpdateMaintenanceIntervals={handleUpdateMaintenanceIntervals}
                isAdmin={isAdmin}
                appConfig={state.appConfig}
                onUpdateAppConfig={handleUpdateAppConfig}
                isAIVideoStudioOpen={isAIVideoStudioOpen}
                setIsAIVideoStudioOpen={setIsAIVideoStudioOpen}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer Version Info */}
      <footer className="py-6 px-4 text-center space-y-2">
        <p className="text-[10px] text-blue-300/50 font-medium">
          v{APP_VERSION}
        </p>
        {isAdmin && (
          <div className="text-[8px] text-blue-300/30 font-mono space-y-1">
            <p>Project: {firebaseConfig.projectId}</p>
            <p>DB: {firebaseConfig.firestoreDatabaseId}</p>
          </div>
        )}
      </footer>
      <button
        onClick={() => {
          setEditingEntry(null);
          setIsEntryModalOpen(true);
        }}
        className="fixed bottom-20 sm:bottom-24 right-4 sm:right-6 bg-blue-600 text-white p-3.5 sm:p-4 rounded-full shadow-2xl hover:bg-blue-700 active:scale-95 transition-all z-40 focus:outline-none focus:ring-4 focus:ring-blue-300"
        title="Novo Lançamento"
        aria-label="Novo Lançamento"
      >
        <PlusCircle className="size-7 sm:size-8" />
      </button>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-slate-200 z-30 pt-1 pb-[max(0.45rem,env(safe-area-inset-bottom,0px))] shadow-[0_-4px_20px_rgba(0,0,0,0.06)]">
        <div className="max-w-md md:max-w-2xl lg:max-w-4xl mx-auto flex items-center justify-between px-1 sm:px-3">
          <NavButton 
            active={activeTab === 'dashboard'} 
            onClick={() => setActiveTab('dashboard')} 
            icon={<LayoutDashboard />} 
            label="Painel" 
          />
          <NavButton 
            active={activeTab === 'maintenance'} 
            onClick={() => setActiveTab('maintenance')} 
            icon={<Fuel />} 
            label="Revisão" 
          />
          <NavButton 
            active={activeTab === 'history'} 
            onClick={() => setActiveTab('history')} 
            icon={<History />} 
            label="Histórico" 
          />
          {isAdmin && (
            <NavButton 
              active={activeTab === 'map'} 
              onClick={() => setActiveTab('map')} 
              icon={<MapPin />} 
              label="Mapa" 
            />
          )}
          <NavButton 
            active={activeTab === 'private'} 
            onClick={() => setActiveTab('private')} 
            icon={<Car />} 
            label="Particular" 
          />
          <NavButton 
            active={activeTab === 'reports'} 
            onClick={() => setActiveTab('reports')} 
            icon={<BarChart3 />} 
            label="Relatórios" 
          />
          <NavButton 
            active={activeTab === 'settings'} 
            onClick={() => setActiveTab('settings')} 
            icon={<Settings />} 
            label="Custos" 
          />
        </div>
      </nav>

      {/* Entry Modal */}
      <AnimatePresence>
        {!state.tutorialOptOut && !dismissedTutorialSession && user && (
          <TutorialModal 
            key="tutorial-modal"
            onClose={(dontShowAgain) => handleCloseTutorial(dontShowAgain)} 
            onStartWithExamples={handleStartWithExamples}
          />
        )}
        {isAdmin && isAIVideoStudioOpen && (
          <AIVideoStudio key="ai-video-studio" onClose={() => setIsAIVideoStudioOpen(false)} />
        )}
        {user && !isDemo && isPrivateCalcOpen && (
          <PrivateRideCalculatorModal
            key="private-ride-calculator"
            isOpen={isPrivateCalcOpen}
            onClose={() => { setIsPrivateCalcOpen(false); setEditingPrivateRide(null); }}
            driverUid={user.uid}
            driverName={user.displayName || 'Motorista'}
            settings={privateRidesSettings}
            entries={state.entries}
            fixedCosts={state.fixedCosts}
            targetKm={state.targetKm}
            existingRides={privateRides}
            editingRide={editingPrivateRide}
            onSaved={() => { setIsPrivateCalcOpen(false); setEditingPrivateRide(null); }}
          />
        )}
        {user && !isDemo && isPrivateSettingsOpen && (
          <PrivateRidesSettingsModal
            key="private-ride-settings"
            isOpen={isPrivateSettingsOpen}
            onClose={() => setIsPrivateSettingsOpen(false)}
            settings={privateRidesSettings}
            onSave={handleSavePrivateSettings}
          />
        )}
        <ManualModal key="manual-modal" isOpen={isManualOpen} onClose={() => setIsManualOpen(false)} />
        {!isDemo && <PWAPrompt key="pwa-prompt" />}
        {isEntryModalOpen && (
          <div key="entry-modal-container" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsEntryModalOpen(false)}
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 200 }}
              className="relative bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl overflow-hidden shadow-2xl text-slate-900"
            >
              <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-slate-50">
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-lg">{editingEntry ? 'Editar Lançamento' : 'Novo Lançamento'}</h2>
                  <span className="text-[10px] font-black px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full">v{APP_VERSION}</span>
                </div>
                <button 
                  onClick={() => {
                    setIsEntryModalOpen(false);
                    setEditingEntry(null);
                  }}
                  className="p-2 hover:bg-slate-200 rounded-full transition-colors"
                >
                  <X className="size-6" />
                </button>
              </div>
              <div className="p-4 max-h-[80vh] overflow-y-auto">
                <EntryForm 
                  onSubmit={handleAddEntry} 
                  categories={state.categories} 
                  earningCategories={state.earningCategories}
                  refundCategories={state.refundCategories}
                  lastKm={lastRecordedKm}
                  entries={state.entries}
                  initialData={editingEntry || undefined}
                  fixedCosts={state.fixedCosts}
                  combustivelPrincipal={state.combustivelPrincipal}
                  onUpdateCombustivelPrincipal={handleUpdateCombustivelPrincipal}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </div>
    </ErrorBoundary>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: ReactNode, label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex-1 min-w-0 flex flex-col items-center justify-center py-1 px-0.5 sm:px-1 rounded-xl transition-colors duration-150 relative select-none",
        active ? "text-blue-600" : "text-slate-500 hover:text-slate-700 active:text-blue-600"
      )}
    >
      <div className={cn(
        "p-1 rounded-lg transition-colors flex items-center justify-center [&>svg]:size-5 sm:[&>svg]:size-5.5 [&>svg]:shrink-0",
        active ? "bg-blue-50 text-blue-600" : "bg-transparent text-slate-500"
      )}>
        {icon}
      </div>
      <span className={cn(
        "text-[9px] sm:text-[10px] uppercase tracking-tighter sm:tracking-tight truncate w-full text-center mt-0.5 leading-tight px-0.5",
        active ? "text-blue-600 font-extrabold" : "text-slate-500 font-semibold"
      )}>
        {label}
      </span>
      {active && (
        <motion.div 
          layoutId="nav-indicator"
          className="w-1.5 h-1.5 bg-blue-600 rounded-full mt-0.5"
        />
      )}
    </button>
  );
}

