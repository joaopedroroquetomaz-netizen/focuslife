/**
 * FocusLife - Camada de Persistência (LocalStorage)
 * Responsável por carregar, validar, salvar e gerenciar dados reais e demonstrativos.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'focuslife_v1_state';
  var memoryFallback = null;

  var DEFAULT_CEILINGS = {
    'Alimentação': 100000,
    'Transporte': 50000,
    'Lazer': 40000,
    'Compras': 40000,
    'Assinaturas': 20000,
    'Contas domésticas': 80000,
    'Moradia': 180000,
    'Saúde': 40000,
    'Educação': 40000,
    'Outros': 30000
  };

  function createDefaultState() {
    return {
      version: 2,
      theme: 'light',
      wallet: {
        initialBalanceCents: 0,
        initialBalanceNote: '',
        initialBalanceBackupCents: null,
        initialBalanceIsDemo: false,
        incomeSources: []
      },
      transactions: [],
      ceilings: Object.assign({}, DEFAULT_CEILINGS),
      tesouracoDecisions: {},
      goals: [],
      focus: { activeGoalId: null, planStatus: 'inactive', proposedCeilings: {}, approvedCeilings: {}, monthlyContributionCents: 0, requiredMonthlyIncomeCents: 0, calculatedAt: null }
    };
  }

  function hasLocalStorage() {
    try {
      var testKey = '__focuslife_test__';
      global.localStorage.setItem(testKey, '1');
      global.localStorage.removeItem(testKey);
      return true;
    } catch (err) {
      return false;
    }
  }

  function sanitizeState(raw) {
    var base = createDefaultState();
    if (!raw || typeof raw !== 'object') {
      return base;
    }

    base.theme = raw.theme === 'dark' ? 'dark' : 'light';

    if (raw.wallet && typeof raw.wallet === 'object') {
      base.wallet.initialBalanceCents = Number.isInteger(raw.wallet.initialBalanceCents)
        ? raw.wallet.initialBalanceCents
        : 0;
      base.wallet.initialBalanceNote = typeof raw.wallet.initialBalanceNote === 'string'
        ? raw.wallet.initialBalanceNote.slice(0, 60)
        : '';
      base.wallet.initialBalanceBackupCents = Number.isInteger(raw.wallet.initialBalanceBackupCents)
        ? raw.wallet.initialBalanceBackupCents
        : null;
      base.wallet.initialBalanceIsDemo = Boolean(raw.wallet.initialBalanceIsDemo);

      if (Array.isArray(raw.wallet.incomeSources)) {
        base.wallet.incomeSources = raw.wallet.incomeSources
          .filter(function (src) {
            return src && typeof src.id === 'string' && typeof src.name === 'string' && Number.isInteger(src.amountCents) && src.amountCents > 0;
          })
          .map(function (src) {
            return {
              id: src.id,
              name: src.name.slice(0, 50),
              amountCents: src.amountCents,
              category: typeof src.category === 'string' ? src.category : 'Outros',
              frequency: typeof src.frequency === 'string' ? src.frequency : 'Mensal',
              active: src.active !== false,
              isDemo: Boolean(src.isDemo)
            };
          });
      }
    }

    if (Array.isArray(raw.transactions)) {
      base.transactions = raw.transactions
        .filter(function (tx) {
          return (
            tx &&
            typeof tx.id === 'string' &&
            typeof tx.description === 'string' &&
            Number.isInteger(tx.amountCents) &&
            tx.amountCents > 0 &&
            (tx.type === 'entrada' || tx.type === 'saida') &&
            typeof tx.date === 'string' &&
            /^\d{4}-\d{2}-\d{2}$/.test(tx.date)
          );
        })
        .map(function (tx) {
          return {
            id: tx.id,
            description: tx.description.slice(0, 80),
            amountCents: tx.amountCents,
            category: typeof tx.category === 'string' && tx.category ? tx.category : 'Outros',
            date: tx.date,
            type: tx.type,
            recurring: Boolean(tx.recurring),
            isDemo: Boolean(tx.isDemo),
            createdAt: typeof tx.createdAt === 'string' ? tx.createdAt : new Date().toISOString()
          };
        });
    }

    if (raw.ceilings && typeof raw.ceilings === 'object') {
      Object.keys(raw.ceilings).forEach(function (cat) {
        var val = raw.ceilings[cat];
        if (Number.isInteger(val) && val >= 0) {
          base.ceilings[cat] = val;
        }
      });
    }

    if (raw.tesouracoDecisions && typeof raw.tesouracoDecisions === 'object') {
      Object.keys(raw.tesouracoDecisions).forEach(function (key) {
        var entry = raw.tesouracoDecisions[key];
        if (entry && typeof entry === 'object' && typeof entry.status === 'string') {
          base.tesouracoDecisions[key] = {
            status: entry.status,
            title: typeof entry.title === 'string' ? entry.title : '',
            category: typeof entry.category === 'string' ? entry.category : '',
            estimatedSavingsCents: Number.isInteger(entry.estimatedSavingsCents) ? entry.estimatedSavingsCents : 0,
            updatedAt: typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString()
          };
        }
      });
    }

    // Metas do Projeto Foco: valores monetários armazenados em centavos.
    if (Array.isArray(raw.goals)) {
      base.goals = raw.goals.filter(function (goal) {
        return goal && typeof goal.id === 'string' && typeof goal.title === 'string' &&
          Number.isInteger(goal.targetAmountCents) && goal.targetAmountCents > 0 &&
          typeof goal.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(goal.deadline);
      }).map(function (goal) {
        var priorities = ['low', 'normal', 'high'];
        var statuses = ['planned', 'active', 'paused', 'completed'];
        return {
          id: goal.id, title: goal.title.slice(0, 70),
          description: typeof goal.description === 'string' ? goal.description.slice(0, 240) : '',
          targetAmountCents: goal.targetAmountCents,
          savedAmountCents: Number.isInteger(goal.savedAmountCents) && goal.savedAmountCents >= 0 ? goal.savedAmountCents : 0,
          deadline: goal.deadline,
          priority: priorities.indexOf(goal.priority) >= 0 ? goal.priority : 'normal',
          status: statuses.indexOf(goal.status) >= 0 ? goal.status : 'planned',
          createdAt: typeof goal.createdAt === 'string' ? goal.createdAt : new Date().toISOString(),
          updatedAt: typeof goal.updatedAt === 'string' ? goal.updatedAt : new Date().toISOString()
        };
      });
    }

    // Apenas uma meta pode comandar os tetos do Modo Foco por vez.
    if (raw.focus && typeof raw.focus === 'object') {
      var goalIds = base.goals.map(function (goal) { return goal.id; });
      base.focus.activeGoalId = typeof raw.focus.activeGoalId === 'string' && goalIds.indexOf(raw.focus.activeGoalId) >= 0 ? raw.focus.activeGoalId : null;
      var statuses = ['inactive', 'draft', 'active'];
      base.focus.planStatus = statuses.indexOf(raw.focus.planStatus) >= 0 ? raw.focus.planStatus : 'inactive';
      ['proposedCeilings', 'approvedCeilings'].forEach(function (field) {
        var values = raw.focus[field];
        if (values && typeof values === 'object' && !Array.isArray(values)) {
          Object.keys(values).forEach(function (category) {
            if (Number.isInteger(values[category]) && values[category] >= 0) base.focus[field][category] = values[category];
          });
        }
      });
      base.focus.monthlyContributionCents = Number.isInteger(raw.focus.monthlyContributionCents) && raw.focus.monthlyContributionCents >= 0 ? raw.focus.monthlyContributionCents : 0;
      base.focus.requiredMonthlyIncomeCents = Number.isInteger(raw.focus.requiredMonthlyIncomeCents) && raw.focus.requiredMonthlyIncomeCents >= 0 ? raw.focus.requiredMonthlyIncomeCents : 0;
      base.focus.calculatedAt = typeof raw.focus.calculatedAt === 'string' ? raw.focus.calculatedAt : null;
    }

    return base;
  }

  function loadState() {
    if (hasLocalStorage()) {
      try {
        var rawText = global.localStorage.getItem(STORAGE_KEY);
        if (!rawText) {
          return createDefaultState();
        }
        return sanitizeState(JSON.parse(rawText));
      } catch (err) {
        return createDefaultState();
      }
    }
    return memoryFallback ? sanitizeState(memoryFallback) : createDefaultState();
  }

  function saveState(state) {
    var clean = sanitizeState(state);
    if (hasLocalStorage()) {
      try {
        global.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
      } catch (err) {
        memoryFallback = clean;
      }
    } else {
      memoryFallback = clean;
    }
    return clean;
  }

  function hasDemoData(state) {
    if (!state) return false;
    if (state.wallet && state.wallet.initialBalanceIsDemo) return true;
    var hasDemoTx = Array.isArray(state.transactions) && state.transactions.some(function (t) { return t.isDemo; });
    var hasDemoSrc = state.wallet && Array.isArray(state.wallet.incomeSources) && state.wallet.incomeSources.some(function (s) { return s.isDemo; });
    return hasDemoTx || hasDemoSrc;
  }

  function shiftMonth(monthKey, delta) {
    var parts = monthKey.split('-');
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10) - 1 + delta;
    var dt = new Date(year, month, 1);
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    return y + '-' + m;
  }

  function loadDemoData(state, referenceMonth) {
    var next = sanitizeState(state);
    next = removeDemoData(next);

    var m0 = referenceMonth;
    var m1 = shiftMonth(referenceMonth, -1);
    var m2 = shiftMonth(referenceMonth, -2);

    if (next.wallet.initialBalanceCents === 0 && !next.wallet.initialBalanceIsDemo) {
      next.wallet.initialBalanceBackupCents = 0;
      next.wallet.initialBalanceCents = 185000; // R$ 1.850,00
      next.wallet.initialBalanceNote = 'Saldo inicial demonstrativo [DEMO]';
      next.wallet.initialBalanceIsDemo = true;
    }

    var demoSources = [
      { id: 'demo_src_1', name: 'Salário Principal', amountCents: 480000, category: 'Salário', frequency: 'Mensal', active: true, isDemo: true },
      { id: 'demo_src_2', name: 'Projeto Freelance Design', amountCents: 95000, category: 'Freelance', frequency: 'Variável', active: true, isDemo: true }
    ];

    var demoTransactions = [
      // Mês -2
      { id: 'demo_tx_m2_1', description: 'Salário Mensal', amountCents: 480000, category: 'Salário', date: m2 + '-05', type: 'entrada', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m2_2', description: 'Aluguel Apartamento', amountCents: 165000, category: 'Moradia', date: m2 + '-06', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m2_3', description: 'Supermercado Central', amountCents: 78000, category: 'Alimentação', date: m2 + '-12', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m2_4', description: 'Energia e Internet', amountCents: 38000, category: 'Contas domésticas', date: m2 + '-15', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m2_5', description: 'Streaming Vídeo e Música', amountCents: 8990, category: 'Assinaturas', date: m2 + '-18', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },

      // Mês -1
      { id: 'demo_tx_m1_1', description: 'Salário Mensal', amountCents: 480000, category: 'Salário', date: m1 + '-05', type: 'entrada', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_2', description: 'Consultoria Pontual', amountCents: 75000, category: 'Freelance', date: m1 + '-19', type: 'entrada', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_3', description: 'Aluguel Apartamento', amountCents: 165000, category: 'Moradia', date: m1 + '-06', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_4', description: 'Supermercado Central', amountCents: 84500, category: 'Alimentação', date: m1 + '-10', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_5', description: 'Energia e Internet', amountCents: 41000, category: 'Contas domésticas', date: m1 + '-15', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_6', description: 'Streaming Vídeo e Música', amountCents: 8990, category: 'Assinaturas', date: m1 + '-18', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m1_7', description: 'Apps de Transporte', amountCents: 31000, category: 'Transporte', date: m1 + '-22', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },

      // Mês atual (aciona Tesouraço realista com tetos em alerta e essenciais preservados)
      { id: 'demo_tx_m0_1', description: 'Salário Mensal', amountCents: 480000, category: 'Salário', date: m0 + '-05', type: 'entrada', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_2', description: 'Freela Landing Page', amountCents: 95000, category: 'Freelance', date: m0 + '-14', type: 'entrada', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_3', description: 'Aluguel Apartamento', amountCents: 165000, category: 'Moradia', date: m0 + '-06', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_4', description: 'Energia, Água e Internet', amountCents: 52000, category: 'Contas domésticas', date: m0 + '-10', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_5', description: 'Supermercado do Mês', amountCents: 74000, category: 'Alimentação', date: m0 + '-08', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_6', description: 'Delivery Restaurantes', amountCents: 36000, category: 'Alimentação', date: m0 + '-19', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_7', description: 'Combustível e Corridas App', amountCents: 37500, category: 'Transporte', date: m0 + '-12', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_8', description: 'Cinema e Passeio Fim de Semana', amountCents: 35000, category: 'Lazer', date: m0 + '-16', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_9', description: 'Compras Online Roupas', amountCents: 46000, category: 'Compras', date: m0 + '-20', type: 'saida', recurring: false, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_10', description: 'Streaming Vídeo e Música', amountCents: 8990, category: 'Assinaturas', date: m0 + '-18', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_11', description: 'Clube de Benefícios Premium', amountCents: 7990, category: 'Assinaturas', date: m0 + '-18', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' },
      { id: 'demo_tx_m0_12', description: 'Plano de Saúde e Farmácia', amountCents: 29000, category: 'Saúde', date: m0 + '-11', type: 'saida', recurring: true, isDemo: true, createdAt: '2026-01-01T10:00:00Z' }
    ];

    next.wallet.incomeSources = next.wallet.incomeSources.concat(demoSources);
    next.transactions = next.transactions.concat(demoTransactions);
    return saveState(next);
  }

  function removeDemoData(state) {
    var next = sanitizeState(state);
    next.transactions = next.transactions.filter(function (tx) { return !tx.isDemo; });
    next.wallet.incomeSources = next.wallet.incomeSources.filter(function (src) { return !src.isDemo; });

    if (next.wallet.initialBalanceIsDemo) {
      next.wallet.initialBalanceCents = Number.isInteger(next.wallet.initialBalanceBackupCents)
        ? next.wallet.initialBalanceBackupCents
        : 0;
      next.wallet.initialBalanceNote = '';
      next.wallet.initialBalanceBackupCents = null;
      next.wallet.initialBalanceIsDemo = false;
    }

    return saveState(next);
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    DEFAULT_CEILINGS: DEFAULT_CEILINGS,
    createDefaultState: createDefaultState,
    loadState: loadState,
    saveState: saveState,
    hasDemoData: hasDemoData,
    loadDemoData: loadDemoData,
    removeDemoData: removeDemoData
  };

  global.FocusLife = global.FocusLife || {};
  global.FocusLife.Storage = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);