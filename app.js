/**
 * FocusLife - Controlador da Aplicação & Gráficos
 * Gerencia estado da UI, navegação, eventos, formulários e renderização de gráficos Canvas.
 */
(function (global) {
  'use strict';

  var Storage = global.FocusLife.Storage;
  var Fin = global.FocusLife.Financeiro;
  var Sem = global.FocusLife.Semaforo;
  var Tes = global.FocusLife.Tesouraco;
  var Metas = global.FocusLife.Metas;

  var VIEW_META = {
    dashboard: { title: 'Dashboard', subtitle: 'Visão geral das suas finanças pessoais' },
    carteira: { title: 'Carteira Financeira', subtitle: 'Saldo inicial, fontes de renda e evolução patrimonial' },
    movimentacoes: { title: 'Movimentações', subtitle: 'Registre entradas, saídas e consulte o histórico' },
    tetos: { title: 'Tetos de Gastos & Semáforo', subtitle: 'Defina limites mensais e acompanhe os alertas automáticos' },
    tesouraco: { title: 'Tesouraço — Inteligência Financeira', subtitle: 'Análise de contenção, recorrências e economia com sua aprovação' },
    relatorios: { title: 'Relatórios', subtitle: 'Comparação mensal, distribuição por categoria e resultados' },
    metas: { title: 'Metas (Projeto Foco)', subtitle: 'Planeje múltiplos objetivos financeiros e prepare o Modo Foco' }
  };

  var CHART_COLORS = [
    '#0F4C3A', '#10B981', '#3B82F6', '#F59E0B', '#EC4899',
    '#8B5CF6', '#F97316', '#14B8A6', '#6366F1', '#64748B'
  ];

  var appState = null;
  var activeView = 'dashboard';
  var selectedMonth = Fin.getCurrentMonthKey();

  function $(id) {
    return document.getElementById(id);
  }

  function showToast(message, variant) {
    var container = $('toast-container');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'toast' + (variant ? ' toast-' + variant : '');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) {
        el.parentNode.removeChild(el);
      }
    }, 3400);
  }

  function showFormError(elId, msg) {
    var el = $(elId);
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  function applyTheme(theme) {
    var safeTheme = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', safeTheme);
    var label = $('theme-label-sidebar');
    if (label) {
      label.textContent = safeTheme === 'dark' ? 'Modo claro' : 'Modo escuro';
    }
  }

  function toggleTheme() {
    appState.theme = appState.theme === 'dark' ? 'light' : 'dark';
    appState = Storage.saveState(appState);
    applyTheme(appState.theme);
    renderChartsForActiveView();
  }

  function getThemeColors() {
    var style = getComputedStyle(document.documentElement);
    return {
      text: style.getPropertyValue('--text-secondary').trim() || '#4E5E56',
      muted: style.getPropertyValue('--text-muted').trim() || '#76877E',
      border: style.getPropertyValue('--border-color').trim() || '#E2E8E5',
      surface: style.getPropertyValue('--bg-surface').trim() || '#FFFFFF',
      income: '#10B981',
      expense: '#64748B',
      primary: '#0F4C3A'
    };
  }

  function populateCategorySelect(selectEl, type) {
    if (!selectEl) return;
    var list = type === 'entrada'
      ? Fin.INCOME_CATEGORIES
      : Fin.EXPENSE_CATEGORIES.map(function (c) { return c.name; });

    selectEl.innerHTML = list.map(function (name) {
      var safe = Fin.escapeHtml(name);
      return '<option value="' + safe + '">' + safe + '</option>';
    }).join('');
  }

  function populateFilterCategories() {
    var select = $('filter-category');
    if (!select) return;
    var current = select.value || 'all';
    var cats = Fin.EXPENSE_CATEGORIES.map(function (c) { return c.name; })
      .concat(Fin.INCOME_CATEGORIES.filter(function (ic) { return ic !== 'Outros'; }));

    var unique = [];
    cats.forEach(function (c) {
      if (unique.indexOf(c) === -1) unique.push(c);
    });

    select.innerHTML = '<option value="all">Todas as categorias</option>' +
      unique.map(function (c) {
        var safe = Fin.escapeHtml(c);
        return '<option value="' + safe + '">' + safe + '</option>';
      }).join('');

    if (unique.indexOf(current) !== -1 || current === 'all') {
      select.value = current;
    }
  }

  function switchView(viewName) {
    if (!VIEW_META[viewName]) return;
    activeView = viewName;

    document.querySelectorAll('.view').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'view-' + viewName);
    });

    document.querySelectorAll('.nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-view') === viewName);
    });

    $('topbar-title').textContent = VIEW_META[viewName].title;
    $('topbar-subtitle').textContent = VIEW_META[viewName].subtitle;

    closeMobileSidebar();
    renderAll();
  }

  function openMobileSidebar() {
    $('sidebar').classList.add('open');
    $('sidebar-backdrop').classList.add('open');
  }

  function closeMobileSidebar() {
    $('sidebar').classList.remove('open');
    $('sidebar-backdrop').classList.remove('open');
  }

  function openQuickModal() {
    var modal = $('quick-tx-modal');
    if (!modal) return;
    showFormError('modal-tx-error', '');
    $('modal-tx-date').value = getDefaultDateForSelectedMonth();
    populateCategorySelect($('modal-tx-category'), $('modal-tx-type').value);
    modal.classList.remove('hidden');
    setTimeout(function () { $('modal-tx-description').focus(); }, 40);
  }

  function closeModal(modalId) {
    var modal = $(modalId);
    if (modal) modal.classList.add('hidden');
  }

  function openGoalModal(goal) {
    var modal = $('goal-modal');
    if (!modal) return;
    showFormError('goal-form-error', '');
    $('goal-deadline').setAttribute('min', Fin.getTodayDateString());

    if (goal) {
      $('modal-goal-title').textContent = 'Editar Meta Financeira';
      $('goal-edit-id').value = goal.id;
      $('goal-title').value = goal.title;
      $('goal-description').value = goal.description || '';
      $('goal-target-amount').value = Fin.formatCentsInput(goal.targetAmountCents);
      $('goal-saved-amount').value = Fin.formatCentsInput(goal.savedAmountCents);
      $('goal-deadline').value = goal.deadline;
      $('goal-priority').value = goal.priority || 'normal';
      $('goal-status').value = goal.status || 'planned';
    } else {
      $('modal-goal-title').textContent = 'Nova Meta Financeira';
      $('goal-edit-id').value = '';
      $('goal-title').value = '';
      $('goal-description').value = '';
      $('goal-target-amount').value = '';
      $('goal-saved-amount').value = '0,00';
      $('goal-deadline').value = '';
      $('goal-priority').value = 'normal';
      $('goal-status').value = 'planned';
    }

    modal.classList.remove('hidden');
    setTimeout(function () { $('goal-title').focus(); }, 40);
  }

  function getDefaultDateForSelectedMonth() {
    var today = Fin.getTodayDateString();
    if (today.slice(0, 7) === selectedMonth) {
      return today;
    }
    return selectedMonth + '-01';
  }

  function updateDemoUI() {
    var hasDemo = Storage.hasDemoData(appState);
    $('btn-clear-demo').classList.toggle('hidden', !hasDemo);
    $('demo-banner').classList.toggle('hidden', !hasDemo);
    $('btn-load-demo').textContent = hasDemo ? 'Recarregar demo' : 'Carregar demo';
  }

  function renderSemaforoHtml(evalObj) {
    var color = evalObj.color;
    return (
      '<div class="semaforo-visual">' +
        '<div class="traffic-lights" aria-hidden="true">' +
          '<span class="traffic-bulb bulb-vermelho ' + (color === 'vermelho' ? 'on' : '') + '"></span>' +
          '<span class="traffic-bulb bulb-laranja ' + (color === 'laranja' ? 'on' : '') + '"></span>' +
          '<span class="traffic-bulb bulb-amarelo ' + (color === 'amarelo' ? 'on' : '') + '"></span>' +
          '<span class="traffic-bulb bulb-verde ' + (color === 'verde' ? 'on' : '') + '"></span>' +
        '</div>' +
        '<div>' +
          '<div class="health-pct">' + evalObj.percentage.toFixed(1).replace('.', ',') + '%</div>' +
          '<p class="health-message">' + Fin.escapeHtml(evalObj.message) + '</p>' +
        '</div>' +
      '</div>' +
      '<div class="progress-track">' +
        '<div class="progress-fill fill-' + color + '" style="width:' + evalObj.progressWidth + '%"></div>' +
      '</div>' +
      '<div class="health-stats-row">' +
        '<div class="mini-stat">' +
          '<div class="mini-stat-label">Utilizado no mês</div>' +
          '<div class="mini-stat-val">' + Fin.formatCents(evalObj.spentCents) + '</div>' +
        '</div>' +
        '<div class="mini-stat">' +
          '<div class="mini-stat-label">Soma dos tetos</div>' +
          '<div class="mini-stat-val">' + Fin.formatCents(evalObj.limitCents) + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderDashboard(analysis) {
    var balanceCents = Fin.getAvailableBalanceCents(appState);
    var summary = analysis.summary;

    $('kpi-saldo').textContent = Fin.formatCents(balanceCents);
    $('kpi-saldo').className = 'kpi-value ' + (balanceCents < 0 ? 'text-danger' : '');
    $('kpi-saldo-sub').textContent = 'Saldo inicial: ' + Fin.formatCents(appState.wallet.initialBalanceCents);

    $('kpi-receitas').textContent = Fin.formatCents(summary.incomeCents);
    $('kpi-receitas-sub').textContent = summary.incomeCount + ' entrada(s) em ' + Fin.formatMonthLabel(selectedMonth);

    $('kpi-despesas').textContent = Fin.formatCents(summary.expenseCents);
    $('kpi-despesas-sub').textContent = summary.expenseCount + ' saída(s) em ' + Fin.formatMonthLabel(selectedMonth);

    $('kpi-resultado').textContent = Fin.formatCents(summary.resultCents, true);
    $('kpi-resultado').className = 'kpi-value ' + (summary.resultCents >= 0 ? 'text-positive' : 'text-danger');
    $('kpi-resultado-sub').textContent = summary.incomeCents > 0
      ? 'Poupança mensal: ' + summary.savingsRatePct.toFixed(1).replace('.', ',') + '%'
      : 'Sem receitas registradas no mês';

    // Semáforo Geral no Dashboard
    var overall = analysis.overallEval;
    var badge = $('dash-health-badge');
    badge.textContent = overall.label;
    badge.className = 'semaforo-pill semaforo-' + overall.color;
    $('dash-health-container').innerHTML = renderSemaforoHtml(overall);

    // Resumo dos tetos (prioriza categorias com gasto ou maior % de uso)
    var sortedCats = analysis.categories.slice().sort(function (a, b) {
      if (b.percentage !== a.percentage) return b.percentage - a.percentage;
      return b.spentCents - a.spentCents;
    }).slice(0, 6);

    $('dash-ceilings-list').innerHTML = sortedCats.map(function (cat) {
      return (
        '<div class="ceiling-row">' +
          '<div class="ceiling-row-top">' +
            '<span class="ceiling-cat-name">' +
              '<span class="dot-status status-' + cat.color + '"></span>' +
              Fin.escapeHtml(cat.name) +
            '</span>' +
            '<span class="ceiling-amounts">' +
              Fin.formatCents(cat.spentCents) + ' / ' + Fin.formatCents(cat.limitCents) +
              ' <strong>(' + cat.percentage.toFixed(0) + '%)</strong>' +
            '</span>' +
          '</div>' +
          '<div class="progress-track">' +
            '<div class="progress-fill fill-' + cat.color + '" style="width:' + cat.progressWidth + '%"></div>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    // Recomendações resumidas do Tesouraço
    var recs = analysis.recommendations.slice(0, 3);
    if (recs.length === 0) {
      $('dash-tesouraco-list').innerHTML =
        '<div class="empty-state">' +
          '<strong>' + Fin.escapeHtml(analysis.modeTitle) + '</strong><br>' +
          'Nenhuma recomendação crítica no momento. Registre suas movimentações para análises contínuas.' +
        '</div>';
    } else {
      $('dash-tesouraco-list').innerHTML = recs.map(function (rec) {
        return renderRecommendationCard(rec, true);
      }).join('');
    }
  }

  function renderWallet() {
    var balanceCents = Fin.getAvailableBalanceCents(appState);
    $('wallet-current-balance').textContent = Fin.formatCents(balanceCents);

    var initialInput = $('input-initial-balance');
    if (document.activeElement !== initialInput) {
      initialInput.value = Fin.formatCentsInput(appState.wallet.initialBalanceCents);
    }
    var noteInput = $('input-initial-note');
    if (document.activeElement !== noteInput) {
      noteInput.value = appState.wallet.initialBalanceNote || '';
    }

    var sources = appState.wallet.incomeSources || [];
    var expectedTotal = 0;
    sources.forEach(function (s) {
      if (s.active !== false) expectedTotal += s.amountCents;
    });
    $('total-expected-income').textContent = 'Previsto: ' + Fin.formatCents(expectedTotal);

    if (sources.length === 0) {
      $('income-sources-list').innerHTML = '<div class="empty-state">Nenhuma fonte de renda cadastrada. Adicione seu salário ou rendas extras ao lado.</div>';
    } else {
      $('income-sources-list').innerHTML = sources.map(function (src) {
        return (
          '<div class="item-row-card">' +
            '<div class="item-row-info">' +
              '<div class="item-row-title">' +
                Fin.escapeHtml(src.name) +
                (src.isDemo ? ' <span class="badge badge-demo">DEMO</span>' : '') +
              '</div>' +
              '<div class="item-row-sub">' +
                Fin.escapeHtml(src.category) + ' &bull; ' + Fin.escapeHtml(src.frequency) +
                ' &bull; <strong>' + Fin.formatCents(src.amountCents) + '</strong>' +
              '</div>' +
            '</div>' +
            '<div class="item-row-actions">' +
              '<button class="btn btn-sm btn-outline" type="button" data-launch-source="' + Fin.escapeHtml(src.id) + '">Lançar no mês</button>' +
              '<button class="btn btn-sm btn-danger-outline" type="button" data-delete-source="' + Fin.escapeHtml(src.id) + '">Excluir</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var monthIncomes = Fin.getTransactionsForMonth(appState, selectedMonth)
      .filter(function (t) { return t.type === 'entrada'; })
      .sort(function (a, b) { return a.date > b.date ? -1 : 1; });

    var incomeSum = monthIncomes.reduce(function (acc, t) { return acc + t.amountCents; }, 0);
    $('wallet-month-income-total').textContent = Fin.formatCents(incomeSum);

    if (monthIncomes.length === 0) {
      $('wallet-incomes-list').innerHTML = '<div class="empty-state">Nenhuma receita registrada em ' + Fin.formatMonthLabel(selectedMonth) + '.</div>';
    } else {
      $('wallet-incomes-list').innerHTML = monthIncomes.map(function (tx) {
        return (
          '<div class="item-row-card">' +
            '<div class="item-row-info">' +
              '<div class="item-row-title">' +
                Fin.escapeHtml(tx.description) +
                (tx.isDemo ? ' <span class="badge badge-demo">DEMO</span>' : '') +
              '</div>' +
              '<div class="item-row-sub">' + Fin.formatDateBR(tx.date) + ' &bull; ' + Fin.escapeHtml(tx.category) + '</div>' +
            '</div>' +
            '<strong class="text-positive">' + Fin.formatCents(tx.amountCents, true) + '</strong>' +
          '</div>'
        );
      }).join('');
    }
  }

  function renderTransactions() {
    var filters = {
      search: $('filter-search').value,
      type: $('filter-type').value,
      category: $('filter-category').value,
      period: $('filter-period').value,
      monthKey: selectedMonth
    };

    var list = Fin.filterTransactions(appState.transactions, filters);
    $('tx-history-summary').textContent = list.length + ' registro(s) encontrado(s)';

    var sumIn = 0;
    var sumOut = 0;
    list.forEach(function (tx) {
      if (tx.type === 'entrada') sumIn += tx.amountCents;
      else sumOut += tx.amountCents;
    });
    var net = sumIn - sumOut;

    $('tx-filtered-totals').innerHTML =
      '<span>Entradas: <strong class="text-positive">' + Fin.formatCents(sumIn) + '</strong></span>' +
      '<span>Saídas: <strong class="text-danger">' + Fin.formatCents(sumOut) + '</strong></span>' +
      '<span>Líquido filtrado: <strong class="' + (net >= 0 ? 'text-positive' : 'text-danger') + '">' + Fin.formatCents(net, true) + '</strong></span>';

    var tbody = $('tx-table-body');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6"><div class="empty-state">Nenhuma movimentação encontrada para os filtros atuais.</div></td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (tx) {
      var isIncome = tx.type === 'entrada';
      return (
        '<tr>' +
          '<td>' + Fin.formatDateBR(tx.date) + '</td>' +
          '<td>' +
            '<div class="tx-desc-cell">' +
              '<strong>' + Fin.escapeHtml(tx.description) + '</strong>' +
              '<div class="tx-badges-inline">' +
                (tx.recurring ? '<span class="badge badge-neutral">Recorrente</span>' : '') +
                (tx.isDemo ? '<span class="badge badge-demo">DEMO</span>' : '') +
              '</div>' +
            '</div>' +
          '</td>' +
          '<td><span class="cat-chip">' + Fin.escapeHtml(tx.category) + '</span></td>' +
          '<td>' +
            '<span class="badge ' + (isIncome ? 'badge-positive' : 'badge-danger') + '">' +
              (isIncome ? 'Entrada' : 'Saída') +
            '</span>' +
          '</td>' +
          '<td class="text-right"><strong class="' + (isIncome ? 'text-positive' : 'text-danger') + '">' + Fin.formatCents(isIncome ? tx.amountCents : -tx.amountCents, true) + '</strong></td>' +
          '<td class="text-right">' +
            '<button class="btn btn-sm btn-danger-outline" type="button" data-delete-tx="' + Fin.escapeHtml(tx.id) + '">Excluir</button>' +
          '</td>' +
        '</tr>'
      );
    }).join('');
  }

  function renderTetos(analysis) {
    var overall = analysis.overallEval;
    var badge = $('tetos-overall-badge');
    badge.textContent = overall.label;
    badge.className = 'semaforo-pill semaforo-' + overall.color;
    $('tetos-overall-panel').innerHTML = renderSemaforoHtml(overall);

    var totalLimits = analysis.categories.reduce(function (sum, c) { return sum + c.limitCents; }, 0);
    $('tetos-total-defined').textContent = 'Total de tetos: ' + Fin.formatCents(totalLimits);

    $('tetos-categories-grid').innerHTML = analysis.categories.map(function (cat) {
      var remainingLabel = cat.remainingCents >= 0
        ? 'Disponível: ' + Fin.formatCents(cat.remainingCents)
        : 'Excedido: ' + Fin.formatCents(Math.abs(cat.remainingCents));

      return (
        '<div class="teto-card">' +
          '<div class="teto-card-head">' +
            '<div>' +
              '<div class="teto-title">' + Fin.escapeHtml(cat.name) + '</div>' +
              '<div class="teto-tag">' + Fin.escapeHtml(cat.essentialityLabel) + '</div>' +
            '</div>' +
            '<span class="semaforo-pill semaforo-' + cat.color + '">' + cat.label + ' &bull; ' + cat.percentage.toFixed(1).replace('.', ',') + '%</span>' +
          '</div>' +
          '<div class="progress-track">' +
            '<div class="progress-fill fill-' + cat.color + '" style="width:' + cat.progressWidth + '%"></div>' +
          '</div>' +
          '<div class="teto-metrics">' +
            '<span>Gasto: <strong>' + Fin.formatCents(cat.spentCents) + '</strong></span>' +
            '<span>' + remainingLabel + '</span>' +
          '</div>' +
          '<p class="teto-msg">' + Fin.escapeHtml(cat.message) + '</p>' +
          '<form class="teto-edit-form" data-ceiling-cat="' + Fin.escapeHtml(cat.name) + '">' +
            '<input type="text" inputmode="decimal" value="' + Fin.formatCentsInput(cat.limitCents) + '" aria-label="Limite mensal de ' + Fin.escapeHtml(cat.name) + '">' +
            '<button class="btn btn-sm btn-primary" type="submit">Salvar teto</button>' +
          '</form>' +
        '</div>'
      );
    }).join('');
  }

  function getClassificationBadgeClass(classification) {
    if (classification === 'Essencial') return 'badge-positive';
    if (classification === 'Atenção') return 'badge-warning';
    if (classification === 'Oportunidade de redução') return 'badge-orange';
    return 'badge-danger';
  }

  function getStatusLabel(status) {
    if (status === 'aprovada') return { text: 'Aprovada', cls: 'badge-positive' };
    if (status === 'aplicada') return { text: 'Aplicada', cls: 'badge-positive' };
    if (status === 'rejeitada') return { text: 'Adiada / Ignorada', cls: 'badge-neutral' };
    return { text: 'Aguardando aprovação', cls: 'badge-warning' };
  }

  function renderRecommendationCard(rec, compact) {
    var statusInfo = getStatusLabel(rec.status);
    var prioClass = rec.priority === 'critico' ? 'badge-danger' : (rec.priority === 'alto' ? 'badge-orange' : 'badge-warning');
    var prioText = rec.priority === 'critico' ? 'Crítico' : (rec.priority === 'alto' ? 'Alto' : 'Preventivo');

    var actionsHtml = '';
    if (rec.status === 'pendente') {
      actionsHtml =
        '<button class="btn btn-sm btn-primary" type="button" data-rec-action="aprovada" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Aprovar plano</button>' +
        '<button class="btn btn-sm btn-outline" type="button" data-rec-action="aplicada" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Marcar como aplicada</button>' +
        (compact ? '' : '<button class="btn btn-sm btn-outline" type="button" data-rec-action="rejeitada" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Ignorar</button>');
    } else if (rec.status === 'aprovada') {
      actionsHtml =
        '<button class="btn btn-sm btn-primary" type="button" data-rec-action="aplicada" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Marcar como aplicada</button>' +
        '<button class="btn btn-sm btn-outline" type="button" data-rec-action="pendente" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Reabrir</button>';
    } else {
      actionsHtml =
        '<button class="btn btn-sm btn-outline" type="button" data-rec-action="pendente" data-rec-key="' + Fin.escapeHtml(rec.key) + '">Reverter para pendente</button>';
    }

    return (
      '<div class="rec-card">' +
        '<div class="rec-card-top">' +
          '<div>' +
            '<div class="rec-title">' + Fin.escapeHtml(rec.title) + '</div>' +
          '</div>' +
          '<div class="tx-badges-inline">' +
            '<span class="badge ' + prioClass + '">' + prioText + '</span>' +
            '<span class="badge ' + getClassificationBadgeClass(rec.classification) + '">' + Fin.escapeHtml(rec.classification) + '</span>' +
            '<span class="badge ' + statusInfo.cls + '">' + statusInfo.text + '</span>' +
          '</div>' +
        '</div>' +
        '<p class="rec-reason">' + Fin.escapeHtml(rec.reason) + '</p>' +
        '<div class="rec-meta">' +
          '<span>Economia estimada: <strong class="text-positive">' + Fin.formatCents(rec.estimatedSavingsCents) + '/mês</strong></span>' +
          '<div class="rec-actions">' + actionsHtml + '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function renderTesouraco(analysis) {
    var bannerClass = 'tes-banner-normal';
    var badgeClass = 'badge-positive';
    var badgeLabel = 'NORMAL';

    if (analysis.mode === 'contencao_critica' || analysis.mode === 'zona_vermelha') {
      bannerClass = 'tes-banner-critico';
      badgeClass = 'badge-danger';
      badgeLabel = analysis.mode === 'contencao_critica' ? 'CONTENÇÃO ATIVA' : 'ZONA VERMELHA';
    } else if (analysis.mode === 'alerta_preventivo') {
      bannerClass = 'tes-banner-preventivo';
      badgeClass = 'badge-orange';
      badgeLabel = 'ALERTA PREVENTIVO';
    }

    $('tesouraco-status-banner').className = 'tesouraco-banner ' + bannerClass;
    $('tesouraco-status-banner').innerHTML =
      '<div>' +
        '<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap">' +
          '<span class="badge ' + badgeClass + '">' + badgeLabel + '</span>' +
          '<h2 class="card-title">' + Fin.escapeHtml(analysis.modeTitle) + '</h2>' +
        '</div>' +
        '<p class="rec-reason">' + Fin.escapeHtml(analysis.modeDescription) + '</p>' +
      '</div>' +
      '<div class="mini-stat">' +
        '<div class="mini-stat-label">Uso geral dos tetos</div>' +
        '<div class="mini-stat-val">' + analysis.overallEval.percentage.toFixed(1).replace('.', ',') + '%</div>' +
      '</div>';

    var m = analysis.metrics;
    $('tes-kpi-potential').textContent = Fin.formatCents(m.potentialSavingsCents);
    $('tes-kpi-critical').textContent = String(m.criticalCategoriesCount);
    $('tes-kpi-recurring').textContent = String(m.recurringReviewCount);
    $('tes-kpi-approved').textContent = String(m.approvedCount + m.appliedCount);
    $('tes-kpi-approved-sub').textContent = Fin.formatCents(m.approvedSavingsCents + m.appliedSavingsCents) + '/mês aprovados/aplicados';

    if (analysis.recommendations.length === 0) {
      $('tesouraco-recommendations-list').innerHTML =
        '<div class="empty-state">Nenhuma recomendação de corte necessária no momento. Continue acompanhando seus tetos.</div>';
    } else {
      $('tesouraco-recommendations-list').innerHTML = analysis.recommendations.map(function (rec) {
        return renderRecommendationCard(rec, false);
      }).join('');
    }

    if (analysis.recurringExpenses.length === 0) {
      $('tesouraco-recurring-list').innerHTML =
        '<div class="empty-state">Nenhum gasto recorrente identificado em ' + Fin.formatMonthLabel(selectedMonth) + '.</div>';
    } else {
      $('tesouraco-recurring-list').innerHTML = analysis.recurringExpenses.map(function (item) {
        return (
          '<div class="item-row-card">' +
            '<div class="item-row-info">' +
              '<div class="item-row-title">' + Fin.escapeHtml(item.description) + '</div>' +
              '<div class="item-row-sub">' +
                Fin.escapeHtml(item.category) + ' &bull; ' + Fin.escapeHtml(item.reason) +
              '</div>' +
            '</div>' +
            '<div class="text-right">' +
              '<strong>' + Fin.formatCents(item.amountCents) + '/mês</strong><br>' +
              '<span class="item-row-sub">' + Fin.formatCents(item.annualImpactCents) + '/ano</span>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var counts = analysis.classificationCounts;
    $('tesouraco-classification-summary').innerHTML =
      '<span class="badge badge-positive">Essencial: ' + (counts['Essencial'] || 0) + '</span>' +
      '<span class="badge badge-warning">Atenção: ' + (counts['Atenção'] || 0) + '</span>' +
      '<span class="badge badge-orange">Oportunidade de redução: ' + (counts['Oportunidade de redução'] || 0) + '</span>' +
      '<span class="badge badge-danger">Corte recomendado: ' + (counts['Corte recomendado'] || 0) + '</span>';

    var tbody = $('tesouraco-classification-body');
    if (analysis.classifiedExpenses.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state">Nenhuma despesa registrada neste mês para classificar.</div></td></tr>';
    } else {
      tbody.innerHTML = analysis.classifiedExpenses.map(function (item) {
        return (
          '<tr>' +
            '<td><strong>' + Fin.escapeHtml(item.description) + '</strong></td>' +
            '<td><span class="cat-chip">' + Fin.escapeHtml(item.category) + '</span></td>' +
            '<td><span class="badge ' + getClassificationBadgeClass(item.classification) + '">' + Fin.escapeHtml(item.classification) + '</span></td>' +
            '<td class="text-muted">' + Fin.escapeHtml(item.reason) + '</td>' +
            '<td class="text-right"><strong>' + Fin.formatCents(item.amountCents) + '</strong></td>' +
          '</tr>'
        );
      }).join('');
    }
  }

  function renderReports(analysis) {
    // Breakdown de categorias
    var catItems = analysis.categories.filter(function (c) { return c.spentCents > 0; })
      .sort(function (a, b) { return b.spentCents - a.spentCents; });
    var totalSpent = catItems.reduce(function (s, c) { return s + c.spentCents; }, 0);

    if (catItems.length === 0) {
      $('reports-categories-breakdown').innerHTML = '<div class="empty-state">Sem despesas no mês selecionado.</div>';
    } else {
      $('reports-categories-breakdown').innerHTML = catItems.map(function (cat, idx) {
        var share = totalSpent > 0 ? ((cat.spentCents / totalSpent) * 100).toFixed(1).replace('.', ',') : '0,0';
        var color = CHART_COLORS[idx % CHART_COLORS.length];
        return (
          '<div class="item-row-card">' +
            '<div class="ceiling-cat-name">' +
              '<span class="dot-status" style="background:' + color + '"></span>' +
              Fin.escapeHtml(cat.name) +
            '</div>' +
            '<div><strong>' + Fin.formatCents(cat.spentCents) + '</strong> <span class="text-muted">(' + share + '%)</span></div>' +
          '</div>'
        );
      }).join('');
    }

    // Histórico Mensal
    var allMonths = Fin.getAllActiveMonthsHistory(appState, selectedMonth);
    $('reports-history-body').innerHTML = allMonths.map(function (row) {
      return (
        '<tr>' +
          '<td><strong>' + Fin.escapeHtml(row.label) + '</strong></td>' +
          '<td class="text-right text-positive">' + Fin.formatCents(row.incomeCents) + '</td>' +
          '<td class="text-right text-danger">' + Fin.formatCents(row.expenseCents) + '</td>' +
          '<td class="text-right"><strong class="' + (row.resultCents >= 0 ? 'text-positive' : 'text-danger') + '">' + Fin.formatCents(row.resultCents, true) + '</strong></td>' +
          '<td class="text-right">' + (row.incomeCents > 0 ? row.savingsRatePct.toFixed(1).replace('.', ',') + '%' : '—') + '</td>' +
        '</tr>'
      );
    }).join('');

    // Resultados das decisões do Tesouraço (acumulado salvo + mês atual)
    var savedDecisions = appState.tesouracoDecisions || {};
    var keys = Object.keys(savedDecisions);
    var approvedOrApplied = keys.filter(function (k) {
      return savedDecisions[k].status === 'aprovada' || savedDecisions[k].status === 'aplicada';
    });
    var realizedCents = keys.reduce(function (sum, k) {
      return savedDecisions[k].status === 'aplicada' ? sum + (savedDecisions[k].estimatedSavingsCents || 0) : sum;
    }, 0);
    var approvedTotalCents = approvedOrApplied.reduce(function (sum, k) {
      return sum + (savedDecisions[k].estimatedSavingsCents || 0);
    }, 0);

    $('reports-tesouraco-metrics').innerHTML =
      '<div class="mini-stat">' +
        '<div class="mini-stat-label">Economia mensal aprovada</div>' +
        '<div class="mini-stat-val text-positive">' + Fin.formatCents(approvedTotalCents) + '</div>' +
      '</div>' +
      '<div class="mini-stat">' +
        '<div class="mini-stat-label">Economia já aplicada</div>' +
        '<div class="mini-stat-val text-positive">' + Fin.formatCents(realizedCents) + '</div>' +
      '</div>';

    if (keys.length === 0) {
      $('reports-tesouraco-list').innerHTML = '<div class="empty-state">Aprove ou marque recomendações na aba Tesouraço para acompanhar o impacto aqui.</div>';
    } else {
      $('reports-tesouraco-list').innerHTML = keys.slice(0, 8).map(function (k) {
        var d = savedDecisions[k];
        var st = getStatusLabel(d.status);
        return (
          '<div class="item-row-card">' +
            '<div class="item-row-info">' +
              '<div class="item-row-title">' + Fin.escapeHtml(d.title || 'Recomendação') + '</div>' +
              '<div class="item-row-sub">' + Fin.escapeHtml(d.category || '') + ' &bull; ' + Fin.formatCents(d.estimatedSavingsCents || 0) + '/mês</div>' +
            '</div>' +
            '<span class="badge ' + st.cls + '">' + st.text + '</span>' +
          '</div>'
        );
      }).join('');
    }
  }

  function renderGoals() {
    var overview = Metas.getGoalsOverview(appState, { Financeiro: Fin });

    $('goals-kpi-total').textContent = String(overview.totalCount);
    $('goals-kpi-total-sub').textContent = overview.activeCount + ' ativa(s) • ' + overview.completedCount + ' concluída(s)';
    $('goals-kpi-target').textContent = Fin.formatCents(overview.totalTargetCents);
    $('goals-kpi-saved').textContent = Fin.formatCents(overview.totalSavedCents);
    $('goals-kpi-saved-sub').textContent = overview.overallPercentage.toFixed(1).replace('.', ',') + '% do total alcançado';
    $('goals-kpi-remaining').textContent = Fin.formatCents(overview.totalRemainingCents);

    var focusBanner = $('goals-focus-banner');
    if (overview.activeFocusGoal) {
      var statusLabel = overview.focusPlanStatus === 'active' ? 'Ativo' : 'Rascunho';
      focusBanner.innerHTML =
        '<div>' +
          '<strong>Modo Foco selecionado:</strong> ' + Fin.escapeHtml(overview.activeFocusGoal.title) +
          ' <span class="badge badge-positive">' + statusLabel + '</span>' +
        '</div>' +
        '<span class="text-muted">Os tetos propostos serão gerados e submetidos à sua aprovação na próxima fase.</span>';
      focusBanner.classList.remove('hidden');
    } else {
      focusBanner.classList.add('hidden');
      focusBanner.innerHTML = '';
    }

    var grid = $('goals-grid');
    if (overview.items.length === 0) {
      grid.innerHTML =
        '<div class="empty-state" style="grid-column:1/-1">' +
          '<strong>Nenhuma meta cadastrada ainda.</strong><br>' +
          'Clique em <strong>Criar Meta</strong> para definir seu primeiro objetivo financeiro.' +
        '</div>';
      return;
    }

    grid.innerHTML = overview.items.map(function (item) {
      var g = item.goal;
      var p = item.progress;
      var prioMeta = Metas.PRIORITY_META[g.priority] || Metas.PRIORITY_META.normal;
      var statusMeta = Metas.STATUS_META[g.status] || Metas.STATUS_META.planned;
      var focusBtnHtml = item.isFocusActive
        ? '<button class="btn btn-sm btn-accent" type="button" data-focus-goal="' + Fin.escapeHtml(g.id) + '" aria-pressed="true">Modo Foco (Rascunho)</button>'
        : '<button class="btn btn-sm btn-primary" type="button" data-focus-goal="' + Fin.escapeHtml(g.id) + '">Ativar Modo Foco</button>';

      return (
        '<article class="goal-card' + (item.isFocusActive ? ' goal-card-focus' : '') + '">' +
          '<div class="goal-card-head">' +
            '<div>' +
              '<h3 class="goal-title">' + Fin.escapeHtml(g.title) + '</h3>' +
              (g.description ? '<p class="goal-desc">' + Fin.escapeHtml(g.description) + '</p>' : '') +
            '</div>' +
            '<div class="goal-badges">' +
              (item.isFocusActive ? '<span class="badge badge-positive">Foco: Rascunho</span>' : '') +
              '<span class="badge ' + prioMeta.badgeClass + '">' + prioMeta.label + '</span>' +
              '<span class="badge ' + statusMeta.badgeClass + '">' + statusMeta.label + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="goal-progress-wrap">' +
            '<div class="goal-progress-top">' +
              '<span>Progresso</span>' +
              '<span>' + p.percentage.toFixed(1).replace('.', ',') + '%</span>' +
            '</div>' +
            '<div class="progress-track">' +
              '<div class="progress-fill fill-' + p.barColor + '" style="width:' + p.progressWidth + '%"></div>' +
            '</div>' +
          '</div>' +
          '<div class="goal-metrics">' +
            '<div class="goal-metric-box">' +
              '<div class="goal-metric-label">Meta</div>' +
              '<div class="goal-metric-value">' + Fin.formatCents(p.targetCents) + '</div>' +
            '</div>' +
            '<div class="goal-metric-box">' +
              '<div class="goal-metric-label">Economizado</div>' +
              '<div class="goal-metric-value text-positive">' + Fin.formatCents(p.savedCents) + '</div>' +
            '</div>' +
            '<div class="goal-metric-box">' +
              '<div class="goal-metric-label">Faltam</div>' +
              '<div class="goal-metric-value">' + Fin.formatCents(p.remainingCents) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="goal-deadline-row">' +
            '<span>Prazo: <strong>' + Fin.escapeHtml(p.deadlineFormatted) + '</strong></span>' +
            '<span class="' + (p.isOverdue ? 'text-danger' : 'text-muted') + '">' + Fin.escapeHtml(p.deadlineText) + '</span>' +
          '</div>' +
          '<div class="goal-actions">' +
            focusBtnHtml +
            '<div class="goal-actions-crud">' +
              '<button class="btn btn-sm btn-outline" type="button" data-edit-goal="' + Fin.escapeHtml(g.id) + '">Editar</button>' +
              '<button class="btn btn-sm btn-danger-outline" type="button" data-delete-goal="' + Fin.escapeHtml(g.id) + '">Excluir</button>' +
            '</div>' +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  /* =========================================================
     Gráficos Canvas Responsivos (Zero Dependências Externas)
     ========================================================= */

  function setupCanvas(canvasId) {
    var canvas = $(canvasId);
    if (!canvas || !canvas.getContext) return null;
    var parent = canvas.parentElement;
    var width = parent ? parent.clientWidth : 400;
    if (width <= 0) return null;
    var height = parseInt(canvas.getAttribute('height'), 10) || 240;
    var dpr = global.devicePixelRatio || 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    return { ctx: ctx, width: width, height: height };
  }

  function formatCompactCurrency(cents) {
    var reais = cents / 100;
    if (Math.abs(reais) >= 1000) {
      return 'R$' + (reais / 1000).toFixed(1).replace('.', ',') + 'k';
    }
    return 'R$' + Math.round(reais);
  }

  function drawGroupedBarChart(canvasId, history, includeResultLine) {
    var setup = setupCanvas(canvasId);
    if (!setup) return;
    var ctx = setup.ctx;
    var w = setup.width;
    var h = setup.height;
    var colors = getThemeColors();

    var pad = { top: 20, right: 16, bottom: 34, left: 60 };
    var plotW = Math.max(40, w - pad.left - pad.right);
    var plotH = Math.max(40, h - pad.top - pad.bottom);

    var maxVal = 10000; // R$ 100 mínimo para escala
    history.forEach(function (item) {
      if (item.incomeCents > maxVal) maxVal = item.incomeCents;
      if (item.expenseCents > maxVal) maxVal = item.expenseCents;
    });
    maxVal = Math.ceil(maxVal * 1.15);

    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    // Grid horizontal
    var steps = 4;
    for (var i = 0; i <= steps; i++) {
      var ratio = i / steps;
      var y = pad.top + plotH - ratio * plotH;
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = colors.muted;
      ctx.textAlign = 'right';
      ctx.fillText(formatCompactCurrency(Math.round(maxVal * ratio)), pad.left - 8, y);
    }

    var groupW = plotW / history.length;
    var barW = Math.min(24, Math.max(8, groupW * 0.28));
    var gap = 4;

    history.forEach(function (item, idx) {
      var cx = pad.left + groupW * idx + groupW / 2;
      var incH = (item.incomeCents / maxVal) * plotH;
      var expH = (item.expenseCents / maxVal) * plotH;

      // Barra Receita
      ctx.fillStyle = colors.income;
      ctx.fillRect(cx - barW - gap / 2, pad.top + plotH - incH, barW, incH);

      // Barra Despesa
      ctx.fillStyle = colors.expense;
      ctx.fillRect(cx + gap / 2, pad.top + plotH - expH, barW, expH);

      // Label mês
      ctx.fillStyle = colors.text;
      ctx.textAlign = 'center';
      ctx.fillText(item.label, cx, h - 14);
    });

    if (includeResultLine && history.length > 1) {
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      history.forEach(function (item, idx) {
        var cx = pad.left + groupW * idx + groupW / 2;
        var val = Math.max(0, item.resultCents);
        var py = pad.top + plotH - (val / maxVal) * plotH;
        if (idx === 0) ctx.moveTo(cx, py);
        else ctx.lineTo(cx, py);
      });
      ctx.stroke();
    }
  }

  function drawLineBalanceChart(canvasId, points) {
    var setup = setupCanvas(canvasId);
    if (!setup) return;
    var ctx = setup.ctx;
    var w = setup.width;
    var h = setup.height;
    var colors = getThemeColors();

    if (points.length <= 1) {
      ctx.fillStyle = colors.muted;
      ctx.font = '13px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Registre movimentações para visualizar a curva de evolução do saldo.', w / 2, h / 2);
      return;
    }

    var pad = { top: 20, right: 20, bottom: 32, left: 66 };
    var plotW = Math.max(40, w - pad.left - pad.right);
    var plotH = Math.max(40, h - pad.top - pad.bottom);

    var minVal = points[0].balanceCents;
    var maxVal = points[0].balanceCents;
    points.forEach(function (p) {
      if (p.balanceCents < minVal) minVal = p.balanceCents;
      if (p.balanceCents > maxVal) maxVal = p.balanceCents;
    });
    if (minVal === maxVal) {
      minVal -= 10000;
      maxVal += 10000;
    } else {
      var margin = Math.round((maxVal - minVal) * 0.15);
      minVal -= margin;
      maxVal += margin;
    }

    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';

    for (var i = 0; i <= 4; i++) {
      var r = i / 4;
      var y = pad.top + plotH - r * plotH;
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();

      ctx.fillStyle = colors.muted;
      ctx.textAlign = 'right';
      ctx.fillText(formatCompactCurrency(Math.round(minVal + (maxVal - minVal) * r)), pad.left - 8, y);
    }

    var coords = points.map(function (p, idx) {
      var x = pad.left + (idx / (points.length - 1)) * plotW;
      var y = pad.top + plotH - ((p.balanceCents - minVal) / (maxVal - minVal)) * plotH;
      return { x: x, y: y, label: p.label };
    });

    // Área suave
    ctx.beginPath();
    ctx.moveTo(coords[0].x, pad.top + plotH);
    coords.forEach(function (c) { ctx.lineTo(c.x, c.y); });
    ctx.lineTo(coords[coords.length - 1].x, pad.top + plotH);
    ctx.closePath();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.fill();

    // Linha principal
    ctx.strokeStyle = colors.income;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    coords.forEach(function (c, idx) {
      if (idx === 0) ctx.moveTo(c.x, c.y);
      else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();

    // Pontos e labels espaçados
    var stepLabel = Math.max(1, Math.ceil(coords.length / 7));
    coords.forEach(function (c, idx) {
      ctx.fillStyle = colors.income;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 3.2, 0, Math.PI * 2);
      ctx.fill();

      if (idx === 0 || idx === coords.length - 1 || idx % stepLabel === 0) {
        ctx.fillStyle = colors.muted;
        ctx.textAlign = 'center';
        ctx.fillText(c.label, c.x, h - 14);
      }
    });
  }

  function drawDonutChart(canvasId, categories) {
    var setup = setupCanvas(canvasId);
    if (!setup) return;
    var ctx = setup.ctx;
    var w = setup.width;
    var h = setup.height;
    var colors = getThemeColors();

    var items = categories.filter(function (c) { return c.spentCents > 0; })
      .sort(function (a, b) { return b.spentCents - a.spentCents; });
    var total = items.reduce(function (s, c) { return s + c.spentCents; }, 0);

    var cx = w / 2;
    var cy = h / 2;
    var radius = Math.min(w, h) * 0.4;
    var inner = radius * 0.58;

    if (total === 0) {
      ctx.strokeStyle = colors.border;
      ctx.lineWidth = radius - inner;
      ctx.beginPath();
      ctx.arc(cx, cy, (radius + inner) / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = colors.muted;
      ctx.font = '12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Sem gastos', cx, cy);
      return;
    }

    var startAngle = -Math.PI / 2;
    items.forEach(function (cat, idx) {
      var sliceAngle = (cat.spentCents / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, startAngle + sliceAngle);
      ctx.arc(cx, cy, inner, startAngle + sliceAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = CHART_COLORS[idx % CHART_COLORS.length];
      ctx.fill();
      startAngle += sliceAngle;
    });

    ctx.fillStyle = colors.text;
    ctx.font = 'bold 12px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(formatCompactCurrency(total), cx, cy);
  }

  function renderChartsForActiveView() {
    var history = Fin.getMonthlyHistory(appState, selectedMonth, 6);
    var evolution = Fin.getBalanceEvolution(appState);

    if (activeView === 'dashboard') {
      drawGroupedBarChart('chart-dashboard-flow', history, false);
    } else if (activeView === 'carteira') {
      drawLineBalanceChart('chart-wallet-evolution', evolution);
    } else if (activeView === 'relatorios') {
      var analysis = Tes.analyze(appState, selectedMonth, { Financeiro: Fin, Semaforo: Sem });
      drawGroupedBarChart('chart-reports-monthly', history, true);
      drawDonutChart('chart-reports-categories', analysis.categories);
      drawLineBalanceChart('chart-reports-balance', evolution);
    }
  }

  function renderAll() {
    var analysis = Tes.analyze(appState, selectedMonth, { Financeiro: Fin, Semaforo: Sem });

    // Badge do Tesouraço no menu lateral
    var pendingCount = analysis.metrics.pendingCount;
    var navBadge = $('nav-tesouraco-badge');
    if (analysis.autoTriggered || pendingCount > 0) {
      navBadge.textContent = String(pendingCount > 0 ? pendingCount : '!');
      navBadge.classList.remove('hidden');
    } else {
      navBadge.classList.add('hidden');
    }

    // Badge de Metas no menu lateral
    var goalsCount = Array.isArray(appState.goals) ? appState.goals.length : 0;
    var metasBadge = $('nav-metas-badge');
    if (metasBadge) {
      if (goalsCount > 0) {
        metasBadge.textContent = String(goalsCount);
        metasBadge.classList.remove('hidden');
      } else {
        metasBadge.classList.add('hidden');
      }
    }

    updateDemoUI();

    if (activeView === 'dashboard') {
      renderDashboard(analysis);
    } else if (activeView === 'carteira') {
      renderWallet();
    } else if (activeView === 'movimentacoes') {
      renderTransactions();
    } else if (activeView === 'tetos') {
      renderTetos(analysis);
    } else if (activeView === 'tesouraco') {
      renderTesouraco(analysis);
    } else if (activeView === 'relatorios') {
      renderReports(analysis);
    } else if (activeView === 'metas') {
      renderGoals();
    }

    renderChartsForActiveView();
  }

  /* =========================================================
     Manipuladores de Eventos & Formulários
     ========================================================= */

  function handleTransactionSubmit(opts) {
    var type = $(opts.typeId).value;
    var description = $(opts.descId).value;
    var amountRaw = $(opts.amountId).value;
    var category = $(opts.catId).value;
    var date = $(opts.dateId).value;
    var recurring = $(opts.recId).checked;

    var validation = Fin.validateTransactionInput({
      type: type,
      description: description,
      amountRaw: amountRaw,
      category: category,
      date: date,
      recurring: recurring
    });

    if (!validation.valid) {
      showFormError(opts.errorId, validation.errors[0]);
      return false;
    }

    showFormError(opts.errorId, '');
    appState.transactions.push(validation.data);
    appState = Storage.saveState(appState);

    // Sincroniza mês selecionado caso usuário lance em outro mês
    selectedMonth = validation.data.date.slice(0, 7);
    $('global-month-input').value = selectedMonth;

    $(opts.descId).value = '';
    $(opts.amountId).value = '';
    $(opts.recId).checked = false;

    showToast('Movimentação registrada com sucesso!');
    renderAll();
    return true;
  }

  function bindEvents() {
    // Navegação
    document.querySelectorAll('.nav-item[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-view'));
      });
    });

    document.querySelectorAll('[data-nav-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-nav-jump'));
      });
    });

    $('btn-open-sidebar').addEventListener('click', openMobileSidebar);
    $('btn-close-sidebar').addEventListener('click', closeMobileSidebar);
    $('sidebar-backdrop').addEventListener('click', closeMobileSidebar);

    // Tema
    $('btn-theme-sidebar').addEventListener('click', toggleTheme);
    $('btn-theme-topbar').addEventListener('click', toggleTheme);

    // Mês global
    var monthInput = $('global-month-input');
    monthInput.value = selectedMonth;
    monthInput.addEventListener('change', function () {
      if (/^\d{4}-\d{2}$/.test(monthInput.value)) {
        selectedMonth = monthInput.value;
        $('tx-date').value = getDefaultDateForSelectedMonth();
        renderAll();
      }
    });

    $('btn-prev-month').addEventListener('click', function () {
      selectedMonth = Fin.shiftMonthKey(selectedMonth, -1);
      monthInput.value = selectedMonth;
      $('tx-date').value = getDefaultDateForSelectedMonth();
      renderAll();
    });

    $('btn-next-month').addEventListener('click', function () {
      selectedMonth = Fin.shiftMonthKey(selectedMonth, 1);
      monthInput.value = selectedMonth;
      $('tx-date').value = getDefaultDateForSelectedMonth();
      renderAll();
    });

    // Demo controls
    $('btn-load-demo').addEventListener('click', function () {
      appState = Storage.loadDemoData(appState, selectedMonth);
      showToast('Dados demonstrativos [DEMO] carregados.');
      renderAll();
    });

    function clearDemoHandler() {
      appState = Storage.removeDemoData(appState);
      showToast('Todos os dados demonstrativos foram removidos.');
      renderAll();
    }
    $('btn-clear-demo').addEventListener('click', clearDemoHandler);
    $('btn-banner-clear-demo').addEventListener('click', clearDemoHandler);

    // Quick Modal
    $('btn-quick-transaction').addEventListener('click', openQuickModal);
    document.querySelectorAll('[data-close-modal]').forEach(function (el) {
      el.addEventListener('click', function () {
        closeModal(el.getAttribute('data-close-modal'));
      });
    });

    document.querySelectorAll('[data-modal-tx-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-modal-tx-type');
        $('modal-tx-type').value = t;
        document.querySelectorAll('[data-modal-tx-type]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        populateCategorySelect($('modal-tx-category'), t);
      });
    });

    $('form-modal-transaction').addEventListener('submit', function (e) {
      e.preventDefault();
      var ok = handleTransactionSubmit({
        typeId: 'modal-tx-type',
        descId: 'modal-tx-description',
        amountId: 'modal-tx-amount',
        catId: 'modal-tx-category',
        dateId: 'modal-tx-date',
        recId: 'modal-tx-recurring',
        errorId: 'modal-tx-error'
      });
      if (ok) closeModal('quick-tx-modal');
    });

    // Formulário Movimentações
    document.querySelectorAll('[data-tx-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var t = btn.getAttribute('data-tx-type');
        $('tx-type').value = t;
        document.querySelectorAll('[data-tx-type]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        populateCategorySelect($('tx-category'), t);
      });
    });

    $('form-transaction').addEventListener('submit', function (e) {
      e.preventDefault();
      handleTransactionSubmit({
        typeId: 'tx-type',
        descId: 'tx-description',
        amountId: 'tx-amount',
        catId: 'tx-category',
        dateId: 'tx-date',
        recId: 'tx-recurring',
        errorId: 'tx-form-error'
      });
    });

    // Filtros de movimentações
    ['filter-search', 'filter-type', 'filter-category', 'filter-period'].forEach(function (id) {
      $(id).addEventListener('input', renderTransactions);
      $(id).addEventListener('change', renderTransactions);
    });

    $('btn-reset-filters').addEventListener('click', function () {
      $('filter-search').value = '';
      $('filter-type').value = 'all';
      $('filter-category').value = 'all';
      $('filter-period').value = 'selected-month';
      renderTransactions();
    });

    // Excluir movimentação (delegação)
    $('tx-table-body').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-delete-tx]');
      if (!btn) return;
      var id = btn.getAttribute('data-delete-tx');
      appState.transactions = appState.transactions.filter(function (tx) { return tx.id !== id; });
      appState = Storage.saveState(appState);
      showToast('Movimentação excluída.');
      renderAll();
    });

    // Carteira: Saldo inicial
    $('form-initial-balance').addEventListener('submit', function (e) {
      e.preventDefault();
      var cents = Fin.parseCurrencyToCents($('input-initial-balance').value, { allowZero: true, allowNegative: true });
      if (cents === null) {
        showFormError('initial-balance-error', 'Informe um valor monetário válido (ex: 1500,00 ou 0,00).');
        return;
      }
      showFormError('initial-balance-error', '');
      appState.wallet.initialBalanceCents = cents;
      appState.wallet.initialBalanceNote = $('input-initial-note').value.trim().slice(0, 60);
      appState.wallet.initialBalanceIsDemo = false;
      appState.wallet.initialBalanceBackupCents = null;
      appState = Storage.saveState(appState);
      showToast('Saldo inicial atualizado!');
      renderAll();
    });

    // Carteira: Fontes de renda
    $('form-income-source').addEventListener('submit', function (e) {
      e.preventDefault();
      var validation = Fin.validateIncomeSourceInput({
        name: $('source-name').value,
        amountRaw: $('source-amount').value,
        category: $('source-category').value,
        frequency: $('source-frequency').value
      });

      if (!validation.valid) {
        showFormError('income-source-error', validation.errors[0]);
        return;
      }

      showFormError('income-source-error', '');
      appState.wallet.incomeSources.push(validation.data);
      appState = Storage.saveState(appState);
      $('source-name').value = '';
      $('source-amount').value = '';
      showToast('Fonte de renda adicionada!');
      renderAll();
    });

    // Ações nas fontes de renda (lançar no mês / excluir)
    $('income-sources-list').addEventListener('click', function (e) {
      var launchBtn = e.target.closest('[data-launch-source]');
      if (launchBtn) {
        var srcId = launchBtn.getAttribute('data-launch-source');
        var src = appState.wallet.incomeSources.find(function (s) { return s.id === srcId; });
        if (!src) return;
        appState.transactions.push({
          id: Fin.generateId('tx'),
          type: 'entrada',
          description: src.name,
          amountCents: src.amountCents,
          category: src.category,
          date: getDefaultDateForSelectedMonth(),
          recurring: src.frequency === 'Mensal',
          isDemo: false,
          createdAt: new Date().toISOString()
        });
        appState = Storage.saveState(appState);
        showToast('Receita "' + src.name + '" lançada em ' + Fin.formatMonthLabel(selectedMonth) + '!');
        renderAll();
        return;
      }

      var delBtn = e.target.closest('[data-delete-source]');
      if (delBtn) {
        var delId = delBtn.getAttribute('data-delete-source');
        appState.wallet.incomeSources = appState.wallet.incomeSources.filter(function (s) { return s.id !== delId; });
        appState = Storage.saveState(appState);
        showToast('Fonte de renda removida.');
        renderAll();
      }
    });

    // Tetos editáveis
    $('tetos-categories-grid').addEventListener('submit', function (e) {
      var form = e.target.closest('[data-ceiling-cat]');
      if (!form) return;
      e.preventDefault();
      var cat = form.getAttribute('data-ceiling-cat');
      var input = form.querySelector('input');
      var cents = Fin.parseCurrencyToCents(input.value, { allowZero: true, allowNegative: false });
      if (cents === null) {
        showToast('Valor inválido para o teto de ' + cat + '. Use números positivos ou 0.', 'error');
        return;
      }
      appState.ceilings[cat] = cents;
      appState = Storage.saveState(appState);
      showToast('Teto de ' + cat + ' atualizado para ' + Fin.formatCents(cents) + '.');
      renderAll();
    });

    // Decisões do Tesouraço (aprovar / aplicar / ignorar) — delegação no documento
    document.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-rec-action]');
      if (!btn) return;
      var action = btn.getAttribute('data-rec-action');
      var key = btn.getAttribute('data-rec-key');
      var analysis = Tes.analyze(appState, selectedMonth, { Financeiro: Fin, Semaforo: Sem });
      var targetRec = analysis.recommendations.find(function (r) { return r.key === key; });

      appState.tesouracoDecisions[key] = {
        status: action,
        title: targetRec ? targetRec.title : 'Recomendação',
        category: targetRec ? targetRec.category : '',
        estimatedSavingsCents: targetRec ? targetRec.estimatedSavingsCents : 0,
        updatedAt: new Date().toISOString()
      };
      appState = Storage.saveState(appState);

      var msgMap = {
        aprovada: 'Recomendação aprovada no seu plano!',
        aplicada: 'Economia registrada como aplicada!',
        rejeitada: 'Recomendação ignorada para este mês.',
        pendente: 'Recomendação reaberta para análise.'
      };
      showToast(msgMap[action] || 'Decisão salva.');
      renderAll();
    });

    // Exportar CSV
    $('btn-export-csv').addEventListener('click', function () {
      var txs = Fin.filterTransactions(appState.transactions, { period: 'all-months' });
      if (txs.length === 0) {
        showToast('Não há movimentações para exportar.', 'warning');
        return;
      }
      var csv = Fin.exportTransactionsCSV(txs);
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = 'focuslife_movimentacoes_' + selectedMonth + '.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast('Arquivo CSV exportado!');
    });

    // Metas (Projeto Foco — Fase 2)
    $('btn-new-goal').addEventListener('click', function () {
      openGoalModal(null);
    });

    $('form-goal').addEventListener('submit', function (e) {
      e.preventDefault();
      var editId = $('goal-edit-id').value.trim();
      var validation = Metas.validateGoalInput({
        title: $('goal-title').value,
        description: $('goal-description').value,
        targetAmountRaw: $('goal-target-amount').value,
        savedAmountRaw: $('goal-saved-amount').value,
        deadline: $('goal-deadline').value,
        priority: $('goal-priority').value,
        status: $('goal-status').value
      }, { Financeiro: Fin });

      if (!validation.valid) {
        showFormError('goal-form-error', validation.errors[0]);
        return;
      }

      showFormError('goal-form-error', '');
      Metas.upsertGoal(appState, validation.data, editId || null, { Financeiro: Fin });
      appState = Storage.saveState(appState);
      closeModal('goal-modal');
      showToast(editId ? 'Meta atualizada com sucesso!' : 'Meta criada com sucesso!');
      renderAll();
    });

    $('goals-grid').addEventListener('click', function (e) {
      var focusBtn = e.target.closest('[data-focus-goal]');
      if (focusBtn) {
        var focusId = focusBtn.getAttribute('data-focus-goal');
        var activated = Metas.activateFocusMode(appState, focusId);
        if (activated) {
          appState = Storage.saveState(appState);
          showToast('Modo Foco ativado em rascunho para "' + activated.title + '".');
          renderAll();
        }
        return;
      }

      var editBtn = e.target.closest('[data-edit-goal]');
      if (editBtn) {
        var editId = editBtn.getAttribute('data-edit-goal');
        var targetGoal = (appState.goals || []).find(function (g) { return g.id === editId; });
        if (targetGoal) openGoalModal(targetGoal);
        return;
      }

      var delBtn = e.target.closest('[data-delete-goal]');
      if (delBtn) {
        var delId = delBtn.getAttribute('data-delete-goal');
        Metas.deleteGoal(appState, delId);
        appState = Storage.saveState(appState);
        showToast('Meta excluída.');
        renderAll();
      }
    });

    // Redesenho responsivo dos gráficos
    var resizeTimer = null;
    global.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(renderChartsForActiveView, 120);
    });
  }

  function init() {
    appState = Storage.loadState();
    applyTheme(appState.theme);
    populateCategorySelect($('tx-category'), 'saida');
    populateCategorySelect($('modal-tx-category'), 'saida');
    populateFilterCategories();
    $('tx-date').value = getDefaultDateForSelectedMonth();
    bindEvents();
    renderAll();
  }

  document.addEventListener('DOMContentLoaded', init);
})(window);