/**
 * FocusLife - Módulo Financeiro Core
 * Regras de negócio, cálculos em centavos inteiros, validações e proteção XSS.
 */
(function (global) {
  'use strict';

  var EXPENSE_CATEGORIES = [
    { name: 'Alimentação', essentiality: 'flexible', label: 'Essencial / Flexível' },
    { name: 'Transporte', essentiality: 'flexible', label: 'Mobilidade / Flexível' },
    { name: 'Lazer', essentiality: 'discretionary', label: 'Discricionário' },
    { name: 'Compras', essentiality: 'discretionary', label: 'Discricionário' },
    { name: 'Assinaturas', essentiality: 'discretionary', label: 'Recorrente / Discricionário' },
    { name: 'Contas domésticas', essentiality: 'essential', label: 'Essencial' },
    { name: 'Moradia', essentiality: 'essential', label: 'Essencial' },
    { name: 'Saúde', essentiality: 'essential', label: 'Essencial' },
    { name: 'Educação', essentiality: 'essential', label: 'Essencial' },
    { name: 'Outros', essentiality: 'discretionary', label: 'Outros' }
  ];

  var INCOME_CATEGORIES = [
    'Salário',
    'Freelance',
    'Investimentos',
    'Aluguel',
    'Presente / Reembolso',
    'Outros'
  ];

  var MONTH_NAMES_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Converte texto monetário (pt-BR ou en-US) para centavos inteiros sem ponto flutuante.
   * Ex.: "1.234,56" -> 123456 | "45.90" -> 4590 | "100" -> 10000
   */
  function parseCurrencyToCents(rawInput, options) {
    var opts = options || {};
    var allowZero = Boolean(opts.allowZero);
    var allowNegative = Boolean(opts.allowNegative);

    if (typeof rawInput === 'number') {
      if (!Number.isFinite(rawInput)) return null;
      rawInput = rawInput.toFixed(2);
    }

    if (typeof rawInput !== 'string') return null;

    var trimmed = rawInput.replace(/R\$/gi, '').replace(/\s+/g, '').trim();
    if (!trimmed) return null;

    var isNegative = false;
    if (trimmed.charAt(0) === '-') {
      isNegative = true;
      trimmed = trimmed.slice(1);
    } else if (trimmed.charAt(0) === '+') {
      trimmed = trimmed.slice(1);
    }

    if (isNegative && !allowNegative) {
      return null;
    }

    if (!/^[0-9.,]+$/.test(trimmed)) {
      return null;
    }

    var lastComma = trimmed.lastIndexOf(',');
    var lastDot = trimmed.lastIndexOf('.');
    var intPart = '';
    var decPart = '00';

    if (lastComma !== -1 && lastDot !== -1) {
      var sepIndex = Math.max(lastComma, lastDot);
      var rawInt = trimmed.slice(0, sepIndex).replace(/[.,]/g, '');
      var rawDec = trimmed.slice(sepIndex + 1);
      if (!/^\d+$/.test(rawInt) || !/^\d{1,2}$/.test(rawDec)) {
        return null;
      }
      intPart = rawInt;
      decPart = rawDec.length === 1 ? rawDec + '0' : rawDec;
    } else if (lastComma !== -1 || lastDot !== -1) {
      var singleSep = lastComma !== -1 ? lastComma : lastDot;
      var before = trimmed.slice(0, singleSep);
      var after = trimmed.slice(singleSep + 1);
      var sepChar = trimmed.charAt(singleSep);
      var sepCount = trimmed.split(sepChar).length - 1;

      if (sepCount > 1) {
        // Múltiplos separadores: trata todos como milhar se cada grupo após o primeiro tiver 3 dígitos
        var groups = trimmed.split(sepChar);
        var validThousands = groups[0].length >= 1 && groups.slice(1).every(function (g) { return /^\d{3}$/.test(g); });
        if (!validThousands) return null;
        intPart = groups.join('');
        decPart = '00';
      } else {
        // Separador único: se tiver 1 ou 2 dígitos depois, é decimal; se tiver 3 dígitos e >= 1 antes, pode ser milhar
        if (!/^\d+$/.test(before) || !/^\d+$/.test(after)) {
          return null;
        }
        if (after.length === 1 || after.length === 2) {
          intPart = before;
          decPart = after.length === 1 ? after + '0' : after;
        } else if (after.length === 3 && before.length >= 1) {
          intPart = before + after;
          decPart = '00';
        } else {
          return null;
        }
      }
    } else {
      if (!/^\d+$/.test(trimmed)) return null;
      intPart = trimmed;
      decPart = '00';
    }

    if (!intPart) intPart = '0';
    var intVal = parseInt(intPart, 10);
    var decVal = parseInt(decPart, 10);
    if (!Number.isSafeInteger(intVal) || !Number.isSafeInteger(decVal)) {
      return null;
    }

    var totalCents = intVal * 100 + decVal;
    if (totalCents > 9999999999) { // Limite de R$ 99.999.999,99
      return null;
    }

    if (isNegative) {
      totalCents = -totalCents;
    }

    if (!allowZero && totalCents === 0) {
      return null;
    }

    return totalCents;
  }

  function formatCents(cents, includeSign) {
    var value = Number.isInteger(cents) ? cents : 0;
    var negative = value < 0;
    var abs = Math.abs(value);
    var intPart = Math.floor(abs / 100);
    var decPart = String(abs % 100).padStart(2, '0');
    var intFormatted = String(intPart).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    var prefix = negative ? '-R$ ' : (includeSign && value > 0 ? '+R$ ' : 'R$ ');
    return prefix + intFormatted + ',' + decPart;
  }

  function formatCentsInput(cents) {
    var value = Number.isInteger(cents) ? cents : 0;
    var negative = value < 0;
    var abs = Math.abs(value);
    var intPart = Math.floor(abs / 100);
    var decPart = String(abs % 100).padStart(2, '0');
    return (negative ? '-' : '') + intPart + ',' + decPart;
  }

  function getCurrentMonthKey(dateObj) {
    var dt = dateObj || new Date();
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    return y + '-' + m;
  }

  function getTodayDateString(dateObj) {
    var dt = dateObj || new Date();
    var y = dt.getFullYear();
    var m = String(dt.getMonth() + 1).padStart(2, '0');
    var d = String(dt.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function shiftMonthKey(monthKey, delta) {
    var parts = String(monthKey).split('-');
    if (parts.length !== 2) return getCurrentMonthKey();
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10) - 1 + delta;
    var dt = new Date(year, month, 1);
    return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0');
  }

  function formatMonthLabel(monthKey) {
    var parts = String(monthKey).split('-');
    if (parts.length !== 2) return monthKey;
    var idx = parseInt(parts[1], 10) - 1;
    var name = MONTH_NAMES_SHORT[idx] || parts[1];
    return name + '/' + parts[0];
  }

  function formatDateBR(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) return dateStr;
    var p = dateStr.split('-');
    return p[2] + '/' + p[1] + '/' + p[0];
  }

  function isValidDateString(dateStr) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr))) return false;
    var p = dateStr.split('-');
    var y = parseInt(p[0], 10);
    var m = parseInt(p[1], 10);
    var d = parseInt(p[2], 10);
    if (m < 1 || m > 12 || d < 1 || d > 31) return false;
    var dt = new Date(y, m - 1, d);
    return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
  }

  function generateId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getCategoryInfo(categoryName) {
    for (var i = 0; i < EXPENSE_CATEGORIES.length; i++) {
      if (EXPENSE_CATEGORIES[i].name === categoryName) {
        return EXPENSE_CATEGORIES[i];
      }
    }
    return { name: categoryName, essentiality: 'discretionary', label: 'Outros' };
  }

  function validateTransactionInput(input) {
    var errors = [];
    var type = input && input.type;
    if (type !== 'entrada' && type !== 'saida') {
      errors.push('Tipo de movimentação inválido.');
    }

    var description = input && typeof input.description === 'string' ? input.description.trim() : '';
    if (description.length < 2 || description.length > 80) {
      errors.push('Informe uma descrição entre 2 e 80 caracteres.');
    }

    var amountCents = typeof input.amountCents === 'number'
      ? (Number.isInteger(input.amountCents) && input.amountCents > 0 ? input.amountCents : null)
      : parseCurrencyToCents(input.amountRaw, { allowZero: false, allowNegative: false });

    if (!amountCents) {
      errors.push('Informe um valor monetário válido maior que zero (ex: 125,50).');
    }

    var category = input && typeof input.category === 'string' ? input.category.trim() : '';
    if (!category) {
      errors.push('Selecione uma categoria.');
    }

    var date = input && typeof input.date === 'string' ? input.date.trim() : '';
    if (!isValidDateString(date)) {
      errors.push('Informe uma data válida.');
    }

    if (errors.length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      data: {
        id: generateId('tx'),
        type: type,
        description: description,
        amountCents: amountCents,
        category: category,
        date: date,
        recurring: Boolean(input.recurring),
        isDemo: false,
        createdAt: new Date().toISOString()
      }
    };
  }

  function validateIncomeSourceInput(input) {
    var errors = [];
    var name = input && typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 2 || name.length > 50) {
      errors.push('Informe o nome da fonte de renda (2 a 50 caracteres).');
    }

    var amountCents = parseCurrencyToCents(input.amountRaw, { allowZero: false, allowNegative: false });
    if (!amountCents) {
      errors.push('Informe um valor previsto válido maior que zero.');
    }

    var category = input && typeof input.category === 'string' ? input.category.trim() : '';
    if (!category) {
      errors.push('Selecione a categoria da fonte de renda.');
    }

    var frequency = input && typeof input.frequency === 'string' ? input.frequency.trim() : 'Mensal';

    if (errors.length > 0) {
      return { valid: false, errors: errors };
    }

    return {
      valid: true,
      data: {
        id: generateId('src'),
        name: name,
        amountCents: amountCents,
        category: category,
        frequency: frequency,
        active: true,
        isDemo: false
      }
    };
  }

  function getAvailableBalanceCents(state) {
    var initial = state && state.wallet && Number.isInteger(state.wallet.initialBalanceCents)
      ? state.wallet.initialBalanceCents
      : 0;
    var txs = (state && Array.isArray(state.transactions)) ? state.transactions : [];
    var totalIn = 0;
    var totalOut = 0;
    for (var i = 0; i < txs.length; i++) {
      if (txs[i].type === 'entrada') {
        totalIn += txs[i].amountCents;
      } else if (txs[i].type === 'saida') {
        totalOut += txs[i].amountCents;
      }
    }
    return initial + totalIn - totalOut;
  }

  function getTransactionsForMonth(state, monthKey) {
    var txs = (state && Array.isArray(state.transactions)) ? state.transactions : [];
    return txs.filter(function (tx) {
      return tx.date && tx.date.slice(0, 7) === monthKey;
    });
  }

  function getMonthlySummary(state, monthKey) {
    var monthTxs = getTransactionsForMonth(state, monthKey);
    var incomeCents = 0;
    var expenseCents = 0;
    var incomeCount = 0;
    var expenseCount = 0;

    for (var i = 0; i < monthTxs.length; i++) {
      if (monthTxs[i].type === 'entrada') {
        incomeCents += monthTxs[i].amountCents;
        incomeCount += 1;
      } else if (monthTxs[i].type === 'saida') {
        expenseCents += monthTxs[i].amountCents;
        expenseCount += 1;
      }
    }

    var resultCents = incomeCents - expenseCents;
    var savingsRatePct = incomeCents > 0
      ? Math.round((resultCents / incomeCents) * 1000) / 10
      : 0;

    return {
      monthKey: monthKey,
      incomeCents: incomeCents,
      expenseCents: expenseCents,
      resultCents: resultCents,
      incomeCount: incomeCount,
      expenseCount: expenseCount,
      savingsRatePct: savingsRatePct
    };
  }

  function getExpensesByCategory(state, monthKey) {
    var monthTxs = getTransactionsForMonth(state, monthKey);
    var map = {};

    EXPENSE_CATEGORIES.forEach(function (c) {
      map[c.name] = 0;
    });

    for (var i = 0; i < monthTxs.length; i++) {
      if (monthTxs[i].type === 'saida') {
        var cat = monthTxs[i].category || 'Outros';
        map[cat] = (map[cat] || 0) + monthTxs[i].amountCents;
      }
    }

    return map;
  }

  function getMonthlyHistory(state, referenceMonth, count) {
    var totalMonths = count || 6;
    var history = [];
    for (var offset = -(totalMonths - 1); offset <= 0; offset++) {
      var mk = shiftMonthKey(referenceMonth, offset);
      var summary = getMonthlySummary(state, mk);
      summary.label = formatMonthLabel(mk);
      history.push(summary);
    }
    return history;
  }

  function getAllActiveMonthsHistory(state, referenceMonth) {
    var txs = (state && Array.isArray(state.transactions)) ? state.transactions : [];
    var monthsSet = {};
    monthsSet[referenceMonth] = true;
    txs.forEach(function (tx) {
      if (tx.date) {
        monthsSet[tx.date.slice(0, 7)] = true;
      }
    });
    var keys = Object.keys(monthsSet).sort().reverse();
    return keys.map(function (mk) {
      var s = getMonthlySummary(state, mk);
      s.label = formatMonthLabel(mk);
      return s;
    });
  }

  function getBalanceEvolution(state) {
    var initial = state && state.wallet && Number.isInteger(state.wallet.initialBalanceCents)
      ? state.wallet.initialBalanceCents
      : 0;
    var txs = (state && Array.isArray(state.transactions)) ? state.transactions.slice() : [];
    txs.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return (a.createdAt || '') < (b.createdAt || '') ? -1 : 1;
    });

    var points = [{
      label: 'Início',
      date: '',
      balanceCents: initial,
      deltaCents: initial,
      description: 'Saldo inicial'
    }];

    var running = initial;
    for (var i = 0; i < txs.length; i++) {
      var delta = txs[i].type === 'entrada' ? txs[i].amountCents : -txs[i].amountCents;
      running += delta;
      points.push({
        label: formatDateBR(txs[i].date).slice(0, 5),
        date: txs[i].date,
        balanceCents: running,
        deltaCents: delta,
        description: txs[i].description
      });
    }

    return points;
  }

  function filterTransactions(transactions, filters) {
    var list = Array.isArray(transactions) ? transactions.slice() : [];
    var f = filters || {};
    var search = (f.search || '').trim().toLowerCase();

    var filtered = list.filter(function (tx) {
      if (f.type && f.type !== 'all' && tx.type !== f.type) return false;
      if (f.category && f.category !== 'all' && tx.category !== f.category) return false;
      if (f.period === 'selected-month' && f.monthKey && tx.date.slice(0, 7) !== f.monthKey) return false;
      if (search) {
        var hay = (tx.description + ' ' + tx.category).toLowerCase();
        if (hay.indexOf(search) === -1) return false;
      }
      return true;
    });

    filtered.sort(function (a, b) {
      if (a.date !== b.date) return a.date > b.date ? -1 : 1;
      return (a.createdAt || '') > (b.createdAt || '') ? -1 : 1;
    });

    return filtered;
  }

  function csvSafeCell(value) {
    var str = String(value === null || value === undefined ? '' : value);
    if (/^[=+\-@\t\r]/.test(str)) {
      str = "'" + str;
    }
    return '"' + str.replace(/"/g, '""') + '"';
  }

  function exportTransactionsCSV(transactions) {
    var header = ['Data', 'Descrição', 'Categoria', 'Tipo', 'Recorrente', 'Origem', 'Valor (R$)'];
    var rows = [header.map(csvSafeCell).join(';')];
    transactions.forEach(function (tx) {
      rows.push([
        formatDateBR(tx.date),
        tx.description,
        tx.category,
        tx.type === 'entrada' ? 'Entrada' : 'Saída',
        tx.recurring ? 'Sim' : 'Não',
        tx.isDemo ? 'DEMO' : 'Real',
        formatCentsInput(tx.amountCents)
      ].map(csvSafeCell).join(';'));
    });
    return '\uFEFF' + rows.join('\r\n');
  }

  var api = {
    EXPENSE_CATEGORIES: EXPENSE_CATEGORIES,
    INCOME_CATEGORIES: INCOME_CATEGORIES,
    escapeHtml: escapeHtml,
    parseCurrencyToCents: parseCurrencyToCents,
    formatCents: formatCents,
    formatCentsInput: formatCentsInput,
    getCurrentMonthKey: getCurrentMonthKey,
    getTodayDateString: getTodayDateString,
    shiftMonthKey: shiftMonthKey,
    formatMonthLabel: formatMonthLabel,
    formatDateBR: formatDateBR,
    isValidDateString: isValidDateString,
    generateId: generateId,
    getCategoryInfo: getCategoryInfo,
    validateTransactionInput: validateTransactionInput,
    validateIncomeSourceInput: validateIncomeSourceInput,
    getAvailableBalanceCents: getAvailableBalanceCents,
    getTransactionsForMonth: getTransactionsForMonth,
    getMonthlySummary: getMonthlySummary,
    getExpensesByCategory: getExpensesByCategory,
    getMonthlyHistory: getMonthlyHistory,
    getAllActiveMonthsHistory: getAllActiveMonthsHistory,
    getBalanceEvolution: getBalanceEvolution,
    filterTransactions: filterTransactions,
    exportTransactionsCSV: exportTransactionsCSV
  };

  global.FocusLife = global.FocusLife || {};
  global.FocusLife.Financeiro = api;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);